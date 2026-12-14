function bindExport(canvas, downloadButton, shareButton, showPreview, notify) {
  const name = "christmas-avatar.png";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const nativeShare = typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" && typeof File === "function";
  let snapshot, timer, busy = false;

  // Cache one promise per drawing. A slow, older encode cannot replace a newer one.
  function prepare() {
    if (!snapshot) {
      snapshot = new Promise(resolve => canvas.toBlob(resolve, "image/png"))
        .catch(() => null);
    }
    return snapshot;
  }

  function invalidate() {
    snapshot = null;
    clearTimeout(timer);
    // Encode after the gesture settles so sharing can use the tap's activation.
    if (nativeShare) timer = setTimeout(prepare, 180);
  }

  function download(blob) {
    const link = document.createElement("a");
    if (ios || !("download" in link) || /MicroMessenger/i.test(navigator.userAgent)) {
      showPreview(blob, "长按图片，选择保存到相册。");
      return;
    }
    let url;
    try {
      url = URL.createObjectURL(blob);
      link.download = name;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      notify("正在下载 PNG 头像");
    } catch {
      showPreview(blob, "无法直接下载，请长按或右键保存图片。");
    } finally {
      link.remove();
      if (url) setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  }

  async function share(blob) {
    if (nativeShare) {
      try {
        const data = { files: [new File([blob], name, { type: "image/png" })] };
        if (navigator.canShare(data)) {
          await navigator.share(data);
          return;
        }
      } catch (error) {
        // Closing the native sheet must never initiate another action.
        if (error.name === "AbortError") return;
      }
    }
    showPreview(blob, "无法直接分享，请先保存图片，再发送给朋友。");
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    try {
      const current = prepare();
      const blob = await current;
      if (current !== snapshot) {
        notify("头像已更改，请重新导出或分享");
      } else if (!blob || !blob.size) {
        snapshot = null;
        notify("图片生成失败，请重试");
      } else {
        await action(blob);
      }
    } finally {
      busy = false;
    }
  }

  downloadButton.addEventListener("click", () => run(download));
  shareButton.addEventListener("click", () => run(share));
  return invalidate;
}
