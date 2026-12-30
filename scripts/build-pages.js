// Writes the static home page and one page per track. Vercel serves these files as-is.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const curriculum = JSON.parse(fs.readFileSync(path.join(root, "data/curriculum.json"), "utf8"));
const videos = JSON.parse(fs.readFileSync(path.join(root, "data/videos.json"), "utf8"));

const AREA_SHORT = {
  1: "역사·지리",
  2: "인문·문학",
  3: "정치·경제",
  4: "과학·기술",
  5: "예술·문화",
  6: "사고·생활",
};
const SPINE = ["T01", "T02", "T03", "T04"];
const PARALLEL = ["T21", "T16", "T17"];

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function trackById(id) {
  return curriculum.tracks.find((track) => track.id === id);
}
function trackTopics(track) {
  return track.levels.flatMap((level) => level.topics);
}
function searchUrl(topic, track) {
  const q = (topic.title + " " + track.title).replace(/[『』]/g, "");
  return "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);
}
function watchUrl(id) {
  return "https://www.youtube.com/watch?v=" + encodeURIComponent(id);
}
function thumbUrl(id) {
  return "https://i.ytimg.com/vi/" + encodeURIComponent(id) + "/hqdefault.jpg";
}

function radarSvg() {
  const labels = curriculum.areas.map((area) => AREA_SHORT[area.id]);
  const values = labels.map(() => 0);
  const size = 320;
  const cx = 160;
  const cy = 158;
  const radius = 108;
  const n = values.length;
  const angle = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const point = (i, r) => [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r];
  const ring = (scale) => values.map((_, i) => point(i, radius * scale).join(",")).join(" ");
  const data = values.map((v, i) => point(i, radius * Math.max(0.04, Math.min(1, v / 100))).join(",")).join(" ");
  const rings = [0.25, 0.5, 0.75, 1]
    .map((scale) => `<polygon points="${ring(scale)}" fill="none" stroke="#e4ddd0" stroke-width="1"></polygon>`)
    .join("");
  const spokes = values
    .map((_, i) => {
      const [x, y] = point(i, radius);
      return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#e4ddd0"></line>`;
    })
    .join("");
  const dots = values
    .map((v, i) => {
      const [x, y] = point(i, radius * Math.max(0.04, Math.min(1, v / 100)));
      return `<circle cx="${x}" cy="${y}" r="3.5" fill="#0f6b62"></circle>`;
    })
    .join("");
  const texts = labels
    .map((label, i) => {
      const [x, y] = point(i, radius + 24);
      return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" font-size="11" fill="#3f3a34">${esc(label)}</text>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="영역별 완료율 육각형">${rings}${spokes}<polygon points="${data}" fill="rgba(15,107,98,0.22)" stroke="#0f6b62" stroke-width="2"></polygon>${dots}${texts}</svg>`;
}

function shell(title, body) {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="진성의 평생 교양 커리큘럼. 역사·지리에서 시작해 여섯 영역을 채워 갑니다.">
  <meta property="og:title" content="나두교양">
  <meta property="og:image" content="/og.jpg">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&family=Noto+Serif+KR:wght@600;700&display=swap" rel="stylesheet">
  <link rel="icon" href="/og.jpg">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <div id="app">${body}</div>
  <script src="/app.js" defer></script>
</body>
</html>
`;
}

function header() {
  return `<header class="top">
      <a class="brand" href="/"><strong>나두교양</strong><span>진성의 평생 교양</span></a>
      <button class="session-btn" type="button" data-login>체크하려면 PIN</button>
    </header>`;
}
function footer() {
  return `<footer><a href="https://tinalinkeom.vercel.app">티나링크엄</a>으로 돌아가기</footer>`;
}

function homePage() {
  const all = curriculum.tracks.flatMap(trackTopics);
  const spine = trackById(SPINE[0]);
  const spineTopic = trackTopics(spine)[0];
  const parallel = trackById(PARALLEL[0]);
  const parallelTopic = trackTopics(parallel)[0];
  const areas = curriculum.areas
    .map((area) => {
      const links = area.trackIds
        .map((id) => {
          const track = trackById(id);
          return `<a class="track-link" href="/track/${id.toLowerCase()}" data-track="${id}">
            <span class="tid">${esc(id)}</span>
            <span>${esc(track.title)}<small>${esc(track.description)}</small></span>
            <span class="pct" data-track-pct="${id}">0%</span>
          </a>`;
        })
        .join("");
      return `<section class="area">
        <div class="area-head"><h2>${esc(area.name)}</h2><span class="muted" data-area-pct="${area.id}">0%</span></div>
        <div class="tracks">${links}</div>
      </section>`;
    })
    .join("");
  const legend = curriculum.areas
    .map((area) => `<div><b>${esc(AREA_SHORT[area.id])}</b> <span data-area-legend="${area.id}">0%</span></div>`)
    .join("");
  const body = `<div class="wrap">
    ${header()}
    <div class="banner" data-banner hidden>체크 저장은 PIN이 준비된 뒤에 열립니다. 지금은 커리큘럼을 볼 수 있습니다.</div>
    <section class="hero">
      <h1>여섯 영역을 천천히 채웁니다</h1>
      <p class="muted">한국사에서 시작해 지리, 동아시아, 세계사로 넓히고, 한 트랙을 나란히 공부합니다.</p>
      <div class="progress-line"><span>전체 진도</span><strong data-overall>0 / ${all.length} · 0%</strong></div>
      <div class="bar" aria-hidden="true"><i data-overall-bar></i></div>
      <div class="radar-wrap">
        <div data-radar>${radarSvg()}</div>
        <div class="legend">${legend}</div>
      </div>
    </section>
    <section class="continue" data-continue>
      <a class="card" href="/track/${spine.id.toLowerCase()}">
        <div class="kicker">이어서 공부하기</div>
        <h2>${esc(spine.id)} ${esc(spine.title)}</h2>
        <p class="muted">${esc(spineTopic.title)}</p>
      </a>
      <a class="card" href="/track/${parallel.id.toLowerCase()}">
        <div class="kicker">함께 가는 트랙</div>
        <h2>${esc(parallel.id)} ${esc(parallel.title)}</h2>
        <p class="muted">${esc(parallelTopic.title)}</p>
      </a>
    </section>
    ${areas}
    ${footer()}
  </div>`;
  return shell("나두교양", body);
}

function trackPage(track) {
  const topics = trackTopics(track);
  const levels = track.levels
    .map((level) => {
      const cards = level.topics
        .map((topic) => {
          const list = Array.isArray(videos[topic.id]) ? videos[topic.id].slice(0, 2) : [];
          const videoHtml = list.length
            ? `<div class="videos">${list
                .map(
                  (video) => `<a class="video" href="${esc(watchUrl(video.id))}" target="_blank" rel="noopener noreferrer">
                    <img src="${esc(thumbUrl(video.id))}" alt="">
                    <div><strong>${esc(video.title)}</strong><span>${esc(video.channel)}</span></div>
                  </a>`,
                )
                .join("")}</div>`
            : "";
          return `<article class="topic" id="${esc(topic.id)}" data-topic="${esc(topic.id)}">
            <div class="topic-top">
              <button class="check" type="button" aria-pressed="false" aria-label="학습 완료" data-check="${esc(topic.id)}"></button>
              <h3>${esc(topic.title)}</h3>
            </div>
            ${videoHtml}
            <a class="search-btn" href="${esc(searchUrl(topic, track))}" target="_blank" rel="noopener noreferrer">유튜브에서 더 찾기</a>
          </article>`;
        })
        .join("");
      return `<section class="level"><h2>${esc(level.label)}</h2>${cards}</section>`;
    })
    .join("");
  const body = `<div class="wrap">
    ${header()}
    <p><a href="/">← 전체 커리큘럼</a></p>
    <div class="banner" data-banner hidden>체크 저장은 PIN이 준비된 뒤에 열립니다.</div>
    <section class="hero">
      <div class="kicker">${esc(track.id)}</div>
      <h1>${esc(track.title)}</h1>
      <p class="muted">${esc(track.description)}</p>
      <div class="progress-line"><span>트랙 진도</span><strong data-track-progress>0 / ${topics.length} · 0%</strong></div>
      <div class="bar" aria-hidden="true"><i data-track-bar></i></div>
    </section>
    ${levels}
    ${footer()}
  </div>`;
  return shell(`${track.id} ${track.title} · 나두교양`, body);
}

fs.writeFileSync(path.join(root, "index.html"), homePage());
fs.mkdirSync(path.join(root, "track"), { recursive: true });
for (const track of curriculum.tracks) {
  fs.writeFileSync(path.join(root, "track", track.id.toLowerCase() + ".html"), trackPage(track));
}
console.log("wrote", 1 + curriculum.tracks.length, "pages");
