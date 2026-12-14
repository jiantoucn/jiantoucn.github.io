const $ = selector => document.querySelector(selector);
const canvas = $("#avatar");
const context = canvas.getContext("2d");
const size = canvas.width;
const base = document.createElement("canvas");
base.width = base.height = size;
const background = base.getContext("2d");
let renderedCrop;
const photos = $("#file");
const hats = Array.from(document.querySelectorAll("#hats img"));
const scale = $("#scale");
const angle = $("#angle");
const cropButton = $("#cropButton");
const dialog = $("#preview");
const transformHandle = $("#transformHandle");
const defaultHat = { x: .525, y: .237, scale: 1, angle: 0 };
const defaultCrop = { x: .5, y: .5, scale: 1, angle: 0 };
// Balance brim heights and pompom positions when switching between silhouettes.
const fit = [
  [.52, 0, 0], [.48, -.004, -.003], [.50, -.025, -.003],
  [.52, 0, 0], [.46, -.025, -.012], [.52, -.057, 0],
  [.56, -.067, .045]
];
let hat = { ...defaultHat };
let crop = { ...defaultCrop };
let selected = 0;
let cropping = false;
let ready = false;
let photo = null;
let request = 0;
let toastTimer;
let previewURL;

function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2600);
}

function closePreview() {
  if (typeof dialog.close === "function") dialog.close();
  else dialog.removeAttribute("open");
  if (previewURL) URL.revokeObjectURL(previewURL);
  previewURL = null;
  $("#result").removeAttribute("src");
}

function showPreview(blob, message) {
  previewURL = URL.createObjectURL(blob);
  $("#result").src = previewURL;
  $("#preview a").href = previewURL;
  $("#preview p").textContent = message;
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

$("#dismiss").onclick = closePreview;
dialog.addEventListener("cancel", event => {
  event.preventDefault();
  closePreview();
});
dialog.addEventListener("click", event => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) closePreview();
});

const invalidate = bindExport(canvas, $("#download"), $("#share"), showPreview, notify);

function constrainCrop(next) {
  // Work in image coordinates. All four corners must remain inside the photo.
  const radians = next.angle * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const extent = Math.abs(cos) + Math.abs(sin);
  const zoom = Math.max(next.scale, extent);
  const factor = zoom / Math.min(photo.naturalWidth, photo.naturalHeight);
  const dx = next.x - .5, dy = next.y - .5;
  function limit(value, length) {
    const max = Math.max(0, (length * factor - extent) / 2);
    return Math.max(-max, Math.min(max, value));
  }
  const u = limit(dx * cos + dy * sin, photo.naturalWidth);
  const v = limit(-dx * sin + dy * cos, photo.naturalHeight);
  return {
    x: .5 + u * cos - v * sin, y: .5 + u * sin + v * cos,
    angle: next.angle, scale: zoom
  };
}

function layer(ctx, image, transform, width, offsetX = 0, offsetY = 0) {
  const height = width * image.naturalHeight / image.naturalWidth;
  ctx.save();
  ctx.imageSmoothingQuality = "high";
  ctx.translate(transform.x * size, transform.y * size);
  ctx.rotate(transform.angle * Math.PI / 180);
  ctx.scale(transform.scale * size, transform.scale * size);
  ctx.drawImage(image, offsetX - width / 2, offsetY - height / 2, width, height);
  ctx.restore();
}

function read() {
  return cropping ? crop : hat;
}

function placeHandle() {
  if (cropping || !ready) return;
  const side = canvas.getBoundingClientRect().width;
  if (!side) return;
  const [width, offsetX, offsetY] = fit[selected];
  const image = hats[selected];
  const height = width * image.naturalHeight / image.naturalWidth;
  const cx = hat.x * side, cy = hat.y * side;
  const u = offsetX + width / 2, v = offsetY + height / 2;
  const radius = Math.max(44, Math.hypot(u, v) * side * hat.scale);
  const bearing = Math.atan2(v, u) + hat.angle * Math.PI / 180;
  const clamp = v => Math.max(22, Math.min(side - 22, v));

  // Anchor to the lower-right corner unless the edge crowds the pivot.
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const a = bearing + turn * Math.PI / 4;
    const reach = turn === 0 ? radius : Math.min(radius, 70);
    const x = clamp(cx + Math.cos(a) * reach);
    const y = clamp(cy + Math.sin(a) * reach);
    if (Math.hypot(x - cx, y - cy) < 36) continue;
    transformHandle.style.left = (100 * x / side) + "%";
    transformHandle.style.top = (100 * y / side) + "%";
    const tilt = Math.atan2(y - cy, x - cx) - Math.PI / 4;
    transformHandle.querySelector("svg").style.transform = "rotate(" + tilt + "rad)";
    transformHandle.hidden = false;
    break;
  }
}

new ResizeObserver(placeHandle).observe(canvas);

function refreshControls() {
  const transform = read();
  scale.min = cropping ? 100 : 10;
  scale.value = Math.round(transform.scale * 100);
  angle.value = Math.round(transform.angle);
  for (const input of [scale, angle]) {
    const percent = 100 * (input.value - input.min) / (input.max - input.min);
    input.style.setProperty("--pos", percent + "%");
  }
  $("#scaleValue").value = scale.value + "%";
  $("#angleValue").value = angle.value + "°";
  placeHandle();
}

function render() {
  if (!ready) return;
  // Cache the square crop so moving a hat never rescales the full camera photo.
  if (renderedCrop !== crop) {
    background.clearRect(0, 0, size, size);
    layer(background, photo, crop, Math.max(1, photo.naturalWidth / photo.naturalHeight));
    renderedCrop = crop;
  }
  context.clearRect(0, 0, size, size);
  context.drawImage(base, 0, 0);
  layer(context, hats[selected], hat, ...fit[selected]);
  refreshControls();
  invalidate();
}

function update(next) {
  if (cropping) crop = constrainCrop(next);
  else hat = next;
  render();
}

function changeMode(value) {
  cropping = value;
  $(".editor").classList.toggle("cropping", value);
  $("#cropButton span").textContent = value ? "完成裁剪" : "调整头像";
  $("#cropButton use").setAttribute("href", value ? "#check" : "#crop");
  canvas.setAttribute("aria-label", "拖动或按方向键移动" + (value ? "头像" : "圣诞帽"));
  refreshControls();
}

bindHatGestures(canvas, read, update, () => ready, () => cropping, transformHandle);
scale.oninput = () => update({ ...read(), scale: Number(scale.value) / 100 });
angle.oninput = () => update({ ...read(), angle: Number(angle.value) });
cropButton.onclick = () => changeMode(!cropping);
$("#reset").onclick = () => update({ ...(cropping ? defaultCrop : defaultHat) });

hats.forEach((img, index) => {
  const button = img.parentElement;
  button.title = img.alt;
  button.onclick = () => {
    hats[selected].parentElement.setAttribute("aria-pressed", "false");
    selected = index;
    button.setAttribute("aria-pressed", "true");
    if (cropping) changeMode(false);
    render();
  };
});

async function loadPhoto(file) {
  if (!file) return;
  const id = ++request;
  const url = URL.createObjectURL(file);
  try {
    const candidate = new Image();
    candidate.src = url;
    await candidate.decode();
    if (request !== id || !candidate.naturalWidth) return;
    photo = candidate;
    crop = { ...defaultCrop };
    hat = { ...defaultHat };
    ready = true;
    $(".editor").classList.remove("empty");
    $("#download").disabled = $("#share").disabled = false;
    cropButton.hidden = false;
    changeMode(false);
    render();
    if (photo.naturalHeight !== photo.naturalWidth) notify("已居中裁剪，点「调整头像」可重新取景");
  } catch {
    if (request === id) notify("无法读取这张图片，请换用 JPG、PNG 或 WebP");
  } finally {
    URL.revokeObjectURL(url);
  }
}

$("#upload").onclick = $("#pickPhoto").onclick = () => photos.click();
photos.onchange = () => {
  const file = photos.files[0];
  photos.value = "";
  loadPhoto(file);
};
document.addEventListener("dragover", event => event.preventDefault());
document.addEventListener("drop", event => {
  event.preventDefault();
  if (!photos.disabled) loadPhoto(event.dataTransfer.files[0]);
});
document.addEventListener("paste", event => {
  if (!photos.disabled) loadPhoto(event.clipboardData?.files[0]);
});

async function start() {
  try {
    await Promise.all(hats.map(img => img.decode()));
    photos.disabled = $("#pickPhoto").disabled = $("#upload").disabled = false;
  } catch {
    notify("素材加载失败，请用新版浏览器打开");
  }
}
start();
