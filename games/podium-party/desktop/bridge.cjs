// The only thing the page can see of the machine it runs on: a handful of named questions, each
// checked again on the other side. It runs in the sandbox, apart from the page's own script.
const { contextBridge, ipcRenderer } = require("electron");

const boot = ipcRenderer.sendSync("boot");
const heard = { overlay: () => {}, window: () => {}, failed: () => {}, film: () => {}, closing: () => {} };
for (const name of Object.keys(heard)) ipcRenderer.on(name, (_e, value) => heard[name](value));

contextBridge.exposeInMainWorld("podiumDesktop", {
    boot,
    write: (slot, text) => ipcRenderer.send("write", String(slot), String(text)),
    remove: (slot) => ipcRenderer.send("remove", String(slot)),
    setWindow: (mode) => ipcRenderer.invoke("window", String(mode)),
    copy: (text) => ipcRenderer.invoke("copy", String(text)),
    openLogs: () => ipcRenderer.send("logs"),
    showFilm: () => ipcRenderer.send("film"),
    storePage: () => ipcRenderer.send("store"),
    feedback: (text) => ipcRenderer.invoke("feedback", String(text)),
    quit: () => ipcRenderer.send("quit"),
    steam: (what, ...args) => ipcRenderer.invoke("steam", String(what), args),
    /** overlay (open or not), window (its mode), failed (a slot that could not be written), film (where the last one went, or nothing), closing */
    on: (name, fn) => {
        if (name in heard && typeof fn === "function") heard[name] = fn;
    },
});
