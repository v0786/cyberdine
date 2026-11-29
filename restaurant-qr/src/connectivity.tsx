import { useEffect, useState } from "react";

export function Connectivity() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online ? null : (
    <p role="alert" className="notice error connection-banner">
      You’re offline. Displayed data may be out of date. Reconnect before
      processing orders.
    </p>
  );
}
