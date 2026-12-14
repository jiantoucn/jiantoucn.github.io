function bindHatGestures(element, read, update, active, cropping, handle) {
  const pointers = new Map();
  const surface = element.parentElement;
  let handleDrag;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const zoom = value => clamp(value, 0.1, 4);
  element.style.touchAction = "none";
  // Consume canvas swipes so the browser does not treat release as a page fling.
  surface.addEventListener("touchmove", event => {
    if (active() && event.cancelable) event.preventDefault();
  }, { passive: false });
  if (element.tabIndex < 0) element.tabIndex = 0;

  function commit({ x, y, scale, angle }) {
    if (![x, y, scale, angle].every(Number.isFinite)) return;
    update({
      x: cropping() ? x : clamp(x, 0, 1),
      y: cropping() ? y : clamp(y, 0, 1),
      scale: zoom(scale),
      angle: ((angle % 360 + 540) % 360) - 180,
    });
  }

  // A single finger is a zero-length pair, so the same math also handles drag.
  function measure(rect) {
    const [a, b = a] = pointers.values();
    const dx = b.clientX - a.clientX;
    const dy = b.clientY - a.clientY;
    return {
      x: ((a.clientX + b.clientX) / 2 - rect.left) / rect.width,
      y: ((a.clientY + b.clientY) / 2 - rect.top) / rect.height,
      span: Math.hypot(dx, dy),
      angle: Math.atan2(dy, dx),
    };
  }

  function beginDrag(event) {
    const hat = read();
    const rect = element.getBoundingClientRect();
    const knob = handle.getBoundingClientRect();
    const dx = knob.left + knob.width / 2 - rect.left - hat.x * rect.width;
    const dy = knob.top + knob.height / 2 - rect.top - hat.y * rect.height;
    return {
      hat, dx, dy, startX: event.clientX, startY: event.clientY,
      bearing: Math.atan2(dy, dx), radius: Math.hypot(dx, dy)
    };
  }

  function moveHandle(event) {
    const drag = handleDrag;
    // Preserve the grab offset, including taps near the edge of the hit area.
    const dx = drag.dx + event.clientX - drag.startX;
    const dy = drag.dy + event.clientY - drag.startY;
    const distance = Math.hypot(dx, dy);
    // One vector gives both the distance ratio and the turn around the hat.
    // Rebase after crossing the centre, where the direction is unstable.
    const bearing = distance < 10 ? null : Math.atan2(dy, dx);
    const turn = bearing === null || drag.bearing === null ? 0 : bearing - drag.bearing;
    drag.bearing = bearing;
    commit({
      ...drag.hat,
      scale: drag.hat.scale * distance / drag.radius,
      angle: read().angle + turn * 180 / Math.PI
    });
  }

  surface.addEventListener("pointerdown", event => {
    if (!active() || event.button !== 0 || pointers.size >= 2) return;
    const onHandle = handle.contains(event.target);
    if (event.target !== element && !onHandle) return;
    // A second finger takes over as a normal pinch, even on the handle.
    handleDrag = onHandle && !pointers.size ? beginDrag(event) : null;
    pointers.set(event.pointerId, event);
    try {
      (onHandle ? handle : element).setPointerCapture(event.pointerId);
    } catch {
      // A fast tap may have ended before capture was granted.
    }
  });

  surface.addEventListener("pointermove", event => {
    if (!pointers.has(event.pointerId)) return;
    if (!active()) return pointers.clear();
    if (handleDrag) {
      pointers.set(event.pointerId, event);
      if (!cropping()) moveHandle(event);
      return;
    }
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const prev = measure(rect);
    pointers.set(event.pointerId, event);
    const next = measure(rect);
    const hat = read();

    // Rotate and scale about the previous midpoint, then move to the new one.
    // Ignore nearly coincident touches, where the angle is unstable.
    const pinch = Math.min(prev.span, next.span) >= 8;
    const turn = pinch ? next.angle - prev.angle : 0;
    const scale = pinch ? zoom(hat.scale * next.span / prev.span) : hat.scale;
    const ratio = scale / hat.scale;
    const dx = (hat.x - prev.x) * ratio;
    const dy = (hat.y - prev.y) * ratio;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    commit({
      x: next.x + dx * cos - dy * sin,
      y: next.y + dx * sin + dy * cos,
      scale,
      angle: hat.angle + turn * 180 / Math.PI,
    });
  });

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    surface.addEventListener(type, event => {
      if (pointers.delete(event.pointerId)) handleDrag = null;
    });
  }
  window.addEventListener("blur", () => {
    pointers.clear();
    handleDrag = null;
  });

  surface.addEventListener("wheel", event => {
    if (!active() || !event.deltaY || pointers.size) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1;
    const hat = read();
    commit({ ...hat, scale: zoom(hat.scale * Math.exp(-event.deltaY * unit / 600)) });
  }, { passive: false });

  handle.addEventListener("keydown", event => {
    if (!active() || cropping() || pointers.size) return;
    const sign = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!sign) return;
    event.preventDefault();
    const step = sign * (event.shiftKey ? 10 : 1);
    const hat = read();
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      commit({ ...hat, scale: hat.scale + step / 100 });
    } else {
      commit({ ...hat, angle: hat.angle + step });
    }
  });

  element.addEventListener("keydown", event => {
    if (!active() || event.ctrlKey || event.metaKey || event.altKey) return;
    const offset = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0],
      ArrowUp: [0, -1], ArrowDown: [0, 1],
    }[event.key];
    if (!offset || !element.clientWidth) return;
    event.preventDefault();
    const hat = read();
    const step = (event.shiftKey ? 10 : 1) / element.clientWidth;
    commit({ ...hat, x: hat.x + offset[0] * step, y: hat.y + offset[1] * step });
  });
}
