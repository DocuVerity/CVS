import { useEffect } from "react";
import { io } from "socket.io-client";

export default function useRealtimeRefresh(callback, eventName) {
  useEffect(() => {
    // const SOCKET_URL = "http://localhost:5000";
    const SOCKET_URL = import.meta.env.VITE_SOCKET_URL;
    // console.log(SOCKET_URL)
    const socket = io(SOCKET_URL);

    socket.on(eventName, callback);

    return () => socket.disconnect();
  }, [callback, eventName]);
}
