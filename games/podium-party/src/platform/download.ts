/** Hands the browser (or the desktop's shell, which has its own idea of where) a file to keep. */
export function download(what: Blob, name: string): void {
    const url = URL.createObjectURL(what);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    // (a large one takes a moment to be read)
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
