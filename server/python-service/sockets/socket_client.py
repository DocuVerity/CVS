import socketio
import os
import time

sio = socketio.Client(reconnection=True, reconnection_attempts=5)
SOCKET_SERVER_URL = os.getenv("SOCKET_SERVER_URL", "http://localhost:5000")

def connect():
    if sio.connected:
        return

    @sio.event
    def connect():
        print("[OK] Python connected to Socket.IO server")

    @sio.event
    def disconnect():
        print("[ERROR] Python disconnected from Socket.IO server")

    @sio.event
    def connect_error(err):
        print("[ERROR] Socket.IO connection error:", err)

    for attempt in range(3):
        try:
            print(f"Socket connect attempt {attempt + 1}")
            sio.connect(SOCKET_SERVER_URL)
            break
        except Exception as e:
            print("Retrying socket connection...", e)
            time.sleep(2)

def emit(event, payload):
    if not sio.connected:
        raise RuntimeError("Socket.IO not connected")
    print(f"Emit -> {event}")
    sio.emit(event, payload)

def emit_with_ack(event, payload):
    if not sio.connected:
        raise RuntimeError("Socket.IO not connected")
    print(f"Emit (ACK) -> {event}")
    sio.emit(event, payload, callback=lambda _: print(f"[OK] ACK received for {event}"))
