import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { UIProvider } from "./ui";
import { Capacitor } from "@capacitor/core";

// Installed web version: keep the whole app on the device so it opens with no internet.
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost") && !Capacitor.isNativePlatform()) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UIProvider>
      <App />
    </UIProvider>
  </StrictMode>,
);
