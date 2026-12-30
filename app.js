(function () {
  const AREA_SHORT = { 1: "역사·지리", 2: "인문·문학", 3: "정치·경제", 4: "과학·기술", 5: "예술·문화", 6: "사고·생활" };
  const SPINE = ["T01", "T02", "T03", "T04"];
  const PARALLEL = ["T21", "T16", "T17"];

  let curriculum = null;
  let items = {};
  let loggedIn = false;
  let writesEnabled = true;
  let dialog = null;
  let password = "";
  let error = "";
  let busy = false;

  function pct(done, total) {
    if (!total) return 0;
    return Math.round((done / total) * 100);
  }
  function trackById(id) {
    return curriculum.tracks.find((track) => track.id === id);
  }
  function trackTopics(track) {
    return track.levels.flatMap((level) => level.topics);
  }
  function countDone(topics) {
    return topics.filter((topic) => items[topic.id] && items[topic.id].done).length;
  }
  function esc(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function nextOpen(track) {
    return trackTopics(track).find((topic) => !(items[topic.id] && items[topic.id].done)) || null;
  }

  async function refresh() {
    const [progressRes, sessionRes] = await Promise.all([
      fetch("/api/progress", { cache: "no-store", credentials: "same-origin" }),
      fetch("/api/session", { cache: "no-store", credentials: "same-origin" }),
    ]);
    if (progressRes.ok) {
      const data = await progressRes.json();
      items = data.items || {};
      writesEnabled = Boolean(data.writesEnabled);
    } else {
      writesEnabled = false;
    }
    if (sessionRes.ok) {
      const data = await sessionRes.json();
      loggedIn = Boolean(data.loggedIn);
      writesEnabled = Boolean(data.writesEnabled);
    }
    render();
  }

  function radarSvg(values, labels) {
    const size = 320, cx = 160, cy = 158, radius = 108, n = values.length;
    const angle = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const point = (i, r) => [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r];
    const ring = (scale) => values.map((_, i) => point(i, radius * scale).join(",")).join(" ");
    const data = values.map((v, i) => point(i, radius * Math.max(0.04, Math.min(1, v / 100))).join(",")).join(" ");
    let html = `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="영역별 완료율 육각형">`;
    [0.25, 0.5, 0.75, 1].forEach((scale) => {
      html += `<polygon points="${ring(scale)}" fill="none" stroke="#e4ddd0" stroke-width="1"></polygon>`;
    });
    values.forEach((_, i) => {
      const [x, y] = point(i, radius);
      html += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#e4ddd0"></line>`;
    });
    html += `<polygon points="${data}" fill="rgba(15,107,98,0.22)" stroke="#0f6b62" stroke-width="2"></polygon>`;
    values.forEach((v, i) => {
      const [x, y] = point(i, radius * Math.max(0.04, Math.min(1, v / 100)));
      html += `<circle cx="${x}" cy="${y}" r="3.5" fill="#0f6b62"></circle>`;
    });
    labels.forEach((label, i) => {
      const [x, y] = point(i, radius + 24);
      html += `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" font-size="11" fill="#3f3a34">${label}</text>`;
    });
    return html + "</svg>";
  }

  function renderHeader() {
    const btn = document.querySelector("[data-login]");
    if (!btn) return;
    if (loggedIn) {
      btn.textContent = "동기화 중 · 로그아웃";
      btn.onclick = doLogout;
    } else {
      btn.textContent = "체크하려면 PIN";
      btn.onclick = () => openDialog({ type: "login" });
    }
  }

  function renderBanner() {
    document.querySelectorAll("[data-banner]").forEach((el) => {
      el.hidden = writesEnabled;
    });
  }

  function renderHome() {
    if (!document.querySelector("[data-overall]")) return;
    const all = curriculum.tracks.flatMap(trackTopics);
    const done = countDone(all);
    document.querySelector("[data-overall]").textContent = done + " / " + all.length + " · " + pct(done, all.length) + "%";
    document.querySelector("[data-overall-bar]").style.width = pct(done, all.length) + "%";
    const areaStats = curriculum.areas.map((area) => {
      const topics = area.trackIds.flatMap((id) => trackTopics(trackById(id)));
      const areaDone = countDone(topics);
      return { area, percent: pct(areaDone, topics.length) };
    });
    document.querySelector("[data-radar]").innerHTML = radarSvg(
      areaStats.map((row) => row.percent),
      areaStats.map((row) => AREA_SHORT[row.area.id]),
    );
    areaStats.forEach((row) => {
      const pctEl = document.querySelector('[data-area-pct="' + row.area.id + '"]');
      const legend = document.querySelector('[data-area-legend="' + row.area.id + '"]');
      if (pctEl) pctEl.textContent = row.percent + "%";
      if (legend) legend.textContent = row.percent + "%";
    });
    curriculum.tracks.forEach((track) => {
      const el = document.querySelector('[data-track-pct="' + track.id + '"]');
      if (el) el.textContent = pct(countDone(trackTopics(track)), trackTopics(track).length) + "%";
    });
    const spineId = SPINE.find((id) => nextOpen(trackById(id))) || SPINE[SPINE.length - 1];
    const spine = trackById(spineId);
    const spineTopic = nextOpen(spine);
    const started = PARALLEL.find((id) => {
      const track = trackById(id);
      const n = countDone(trackTopics(track));
      return n > 0 && n < trackTopics(track).length;
    });
    const parallelId = started || PARALLEL.find((id) => nextOpen(trackById(id))) || PARALLEL[0];
    const parallel = trackById(parallelId);
    const parallelTopic = nextOpen(parallel);
    const box = document.querySelector("[data-continue]");
    box.innerHTML = "";
    if (spineTopic) {
      box.insertAdjacentHTML("beforeend", `<a class="card" href="/track/${spine.id.toLowerCase()}"><div class="kicker">이어서 공부하기</div><h2>${esc(spine.id)} ${esc(spine.title)}</h2><p class="muted">${esc(spineTopic.title)}</p></a>`);
    }
    if (parallelTopic) {
      box.insertAdjacentHTML("beforeend", `<a class="card" href="/track/${parallel.id.toLowerCase()}"><div class="kicker">함께 가는 트랙</div><h2>${esc(parallel.id)} ${esc(parallel.title)}</h2><p class="muted">${esc(parallelTopic.title)}</p></a>`);
    }
  }

  function renderTrack() {
    const progress = document.querySelector("[data-track-progress]");
    if (!progress) return;
    const id = location.pathname.split("/").pop().toUpperCase();
    const track = trackById(id);
    if (!track) return;
    const topics = trackTopics(track);
    const done = countDone(topics);
    progress.textContent = done + " / " + topics.length + " · " + pct(done, topics.length) + "%";
    document.querySelector("[data-track-bar]").style.width = pct(done, topics.length) + "%";
    topics.forEach((topic) => {
      const checked = Boolean(items[topic.id] && items[topic.id].done);
      const article = document.querySelector('[data-topic="' + topic.id + '"]');
      const button = document.querySelector('[data-check="' + topic.id + '"]');
      if (!article || !button) return;
      article.classList.toggle("done", checked);
      button.setAttribute("aria-pressed", checked ? "true" : "false");
      button.setAttribute("aria-label", checked ? "완료 표시 해제" : "학습 완료");
      button.textContent = checked ? "✓" : "";
      button.onclick = () => requestToggle(topic, !checked);
    });
  }

  function render() {
    if (!curriculum) return;
    renderHeader();
    renderBanner();
    renderHome();
    renderTrack();
    renderDialog();
  }

  function openDialog(next) {
    dialog = next;
    error = "";
    renderDialog();
  }

  function requestToggle(topic, nextDone) {
    error = "";
    if (!writesEnabled) return openDialog({ type: "locked" });
    if (!loggedIn) return openDialog({ type: "login", topic, nextDone });
    openDialog({ type: "confirm", topic, nextDone });
  }

  function renderDialog() {
    const old = document.querySelector(".overlay");
    if (old) old.remove();
    if (!dialog) return;
    const overlay = document.createElement("div");
    overlay.className = "overlay";
    overlay.addEventListener("click", () => { if (!busy) { dialog = null; renderDialog(); } });
    const box = document.createElement("div");
    box.className = "dialog";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.addEventListener("click", (e) => e.stopPropagation());
    if (dialog.type === "locked") {
      box.innerHTML = `<h2>체크 저장이 잠겨 있습니다</h2><p>PIN이 준비되면 학습 완료를 저장할 수 있습니다. 지금은 목록만 볼 수 있습니다.</p><div class="row"><button class="primary" type="button">닫기</button></div>`;
      box.querySelector("button").onclick = () => { dialog = null; renderDialog(); };
    } else if (dialog.type === "login") {
      box.innerHTML = `<form><h2>PIN 확인</h2><p>한 번 입력하면 이 기기에서 체크가 서버에 저장되고, 다른 기기와 맞춰집니다.</p><input type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" enterkeyhint="done" maxlength="12" placeholder="숫자 PIN" aria-label="숫자 PIN"><p class="err"></p><div class="row"><button class="ghost" type="button">취소</button><button class="primary" type="submit">로그인</button></div></form>`;
      const input = box.querySelector("input");
      input.value = password;
      input.addEventListener("input", () => {
        password = input.value.replace(/\D/g, "").slice(0, 12);
        input.value = password;
      });
      box.querySelector(".err").textContent = error;
      box.querySelector(".ghost").onclick = () => { dialog = null; renderDialog(); };
      box.querySelector("form").onsubmit = submitLogin;
      box.querySelector(".primary").disabled = busy;
    } else if (dialog.type === "confirm") {
      box.innerHTML = `<h2>${dialog.nextDone ? "학습 완료" : "완료 표시 해제"}</h2><p></p><p class="err"></p><div class="row"><button class="ghost" type="button">취소</button><button class="primary" type="button"></button></div>`;
      box.querySelector("p").textContent = dialog.topic.title;
      box.querySelector(".err").textContent = error;
      box.querySelector(".primary").textContent = dialog.nextDone ? "학습 완료 확인" : "해제 확인";
      box.querySelector(".primary").disabled = busy;
      box.querySelector(".ghost").onclick = () => { dialog = null; renderDialog(); };
      box.querySelector(".primary").onclick = confirmToggle;
    }
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    const input = box.querySelector("input");
    if (input) input.focus();
  }

  async function submitLogin(event) {
    event.preventDefault();
    busy = true;
    error = "";
    renderDialog();
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ password }),
      });
      if (res.status === 400) { error = "숫자 PIN을 입력해 주세요."; return; }
      if (res.status === 401) { error = "PIN이 맞지 않습니다."; return; }
      if (res.status === 429) { error = "시도가 너무 많습니다. 잠시 뒤 다시 해 주세요."; return; }
      if (res.status === 503) { error = "체크 저장이 아직 잠겨 있습니다."; return; }
      if (!res.ok) { error = "로그인하지 못했습니다."; return; }
      password = "";
      loggedIn = true;
      const pending = dialog;
      dialog = pending && pending.topic ? { type: "confirm", topic: pending.topic, nextDone: pending.nextDone } : null;
    } catch (e) {
      error = "서버에 연결하지 못했습니다.";
    } finally {
      busy = false;
      render();
    }
  }

  async function confirmToggle() {
    if (!dialog || !dialog.topic) return;
    busy = true;
    error = "";
    renderDialog();
    try {
      const res = await fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ topicId: dialog.topic.id, done: dialog.nextDone }),
      });
      if (res.status === 401) {
        loggedIn = false;
        dialog = { type: "login", topic: dialog.topic, nextDone: dialog.nextDone };
        return;
      }
      if (!res.ok) { error = "저장하지 못했습니다."; return; }
      const data = await res.json();
      items = data.items || {};
      dialog = null;
    } catch (e) {
      error = "서버에 연결하지 못했습니다.";
    } finally {
      busy = false;
      render();
    }
  }

  async function doLogout() {
    await fetch("/api/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    loggedIn = false;
    render();
  }

  document.querySelector("[data-login]")?.addEventListener("click", () => openDialog({ type: "login" }));

  fetch("/data/curriculum.json")
    .then((res) => res.json())
    .then((data) => {
      curriculum = data;
      return refresh();
    })
    .catch(() => {});

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh().catch(() => {});
  });
  setInterval(() => {
    if (document.visibilityState === "visible") refresh().catch(() => {});
  }, 20000);
})();
