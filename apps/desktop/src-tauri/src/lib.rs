use std::io::{ErrorKind, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

#[derive(Clone, Default)]
struct LanHub {
    stream: Arc<Mutex<Option<TcpStream>>>,
    stop: Arc<Mutex<Arc<AtomicBool>>>,
}

fn local_ip() -> String {
    let socket = match UdpSocket::bind("0.0.0.0:0") {
        Ok(socket) => socket,
        Err(_) => return "127.0.0.1".into(),
    };
    if socket.connect("8.8.8.8:80").is_ok() {
        if let Ok(addr) = socket.local_addr() {
            return addr.ip().to_string();
        }
    }
    "127.0.0.1".into()
}

fn prepare_stream(stream: &TcpStream) -> Result<(), String> {
    stream.set_nodelay(true).map_err(|e| e.to_string())?;
    // Windows accepted sockets inherit the listener's nonblocking flag.
    stream.set_nonblocking(false).map_err(|e| e.to_string())?;
    stream
        .set_read_timeout(Some(Duration::from_millis(250)))
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn spawn_reader(app: AppHandle, mut stream: TcpStream, stop: Arc<AtomicBool>) {
    thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            if stop.load(Ordering::SeqCst) {
                break;
            }
            match stream.read(&mut chunk) {
                Ok(0) => {
                    let _ = app.emit("lan-status", "連線已中斷");
                    break;
                }
                Ok(n) => {
                    buf.extend_from_slice(&chunk[..n]);
                    while let Some(pos) = buf.iter().position(|b| *b == b'\n') {
                        let line = buf.drain(..=pos).collect::<Vec<_>>();
                        let payload = String::from_utf8_lossy(&line).trim().to_string();
                        if !payload.is_empty() {
                            let _ = app.emit("lan-message", payload);
                        }
                    }
                }
                Err(err)
                    if err.kind() == ErrorKind::TimedOut
                        || err.kind() == ErrorKind::WouldBlock
                        || err.kind() == ErrorKind::Interrupted =>
                {
                    continue;
                }
                Err(err) => {
                    let _ = app.emit("lan-status", format!("連線讀取失敗：{err}"));
                    break;
                }
            }
        }
    });
}

fn reset_hub(hub: &LanHub) {
    if let Ok(stop) = hub.stop.lock() {
        stop.store(true, Ordering::SeqCst);
    }
    if let Ok(mut stream) = hub.stream.lock() {
        if let Some(existing) = stream.take() {
            let _ = existing.shutdown(Shutdown::Both);
        }
    }
}

#[tauri::command]
fn lan_local_ip() -> String {
    local_ip()
}

#[tauri::command]
fn lan_host_start(app: AppHandle, hub: State<LanHub>, port: u16) -> Result<(), String> {
    reset_hub(&hub);
    let stop = Arc::new(AtomicBool::new(false));
    *hub.stop.lock().map_err(|e| e.to_string())? = stop.clone();
    let listener = TcpListener::bind(("0.0.0.0", port)).map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let hub_clone = hub.inner().clone();
    thread::spawn(move || {
        let _ = app.emit("lan-status", format!("房間已建立，埠 {port}"));
        loop {
            if stop.load(Ordering::SeqCst) {
                break;
            }
            match listener.accept() {
                Ok((stream, addr)) => {
                    if let Err(err) = prepare_stream(&stream) {
                        let _ = app.emit("lan-status", format!("連線設定失敗：{err}"));
                        break;
                    }
                    if let Ok(reader) = stream.try_clone() {
                        spawn_reader(app.clone(), reader, stop.clone());
                    }
                    if let Ok(mut slot) = hub_clone.stream.lock() {
                        *slot = Some(stream);
                    }
                    let _ = app.emit("lan-status", format!("對手已加入：{addr}"));
                    break;
                }
                Err(err) if err.kind() == ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(80));
                }
                Err(err) => {
                    let _ = app.emit("lan-status", format!("等待連線失敗：{err}"));
                    break;
                }
            }
        }
    });
    Ok(())
}

#[tauri::command]
fn lan_join(app: AppHandle, hub: State<LanHub>, ip: String, port: u16) -> Result<(), String> {
    reset_hub(&hub);
    let stream = TcpStream::connect((ip.as_str(), port)).map_err(|e| e.to_string())?;
    prepare_stream(&stream)?;
    let stop = Arc::new(AtomicBool::new(false));
    *hub.stop.lock().map_err(|e| e.to_string())? = stop.clone();
    let reader = stream.try_clone().map_err(|e| e.to_string())?;
    spawn_reader(app.clone(), reader, stop);
    *hub.stream.lock().map_err(|e| e.to_string())? = Some(stream);
    let _ = app.emit("lan-status", "已連上房主");
    Ok(())
}

#[tauri::command]
fn lan_send(hub: State<LanHub>, payload: String) -> Result<(), String> {
    let mut guard = hub.stream.lock().map_err(|e| e.to_string())?;
    let stream = guard.as_mut().ok_or_else(|| "尚未連線".to_string())?;
    let mut bytes = payload.into_bytes();
    bytes.push(b'\n');
    stream.write_all(&bytes).map_err(|e| e.to_string())?;
    stream.flush().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn lan_disconnect(hub: State<LanHub>) -> Result<(), String> {
    reset_hub(&hub);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(LanHub::default())
        .invoke_handler(tauri::generate_handler![
            lan_local_ip,
            lan_host_start,
            lan_join,
            lan_send,
            lan_disconnect
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
