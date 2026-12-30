// Local static server plus the Vercel-style api/*.js handlers.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const root = path.join(__dirname, "..");
const port = Number(process.env.PORT || 43124);

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
};

function sendFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname.startsWith("/api/")) {
    const name = url.pathname.slice("/api/".length);
    if (!/^[a-z]+$/.test(name)) {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    const mod = require(path.join(root, "api", name + ".js"));
    await mod(req, res);
    return;
  }
  let file = path.join(root, url.pathname === "/" ? "index.html" : url.pathname);
  if (!file.startsWith(root)) {
    res.statusCode = 403;
    res.end("forbidden");
    return;
  }
  if (!path.extname(file) && fs.existsSync(file + ".html")) file += ".html";
  sendFile(res, file);
});

server.listen(port, "127.0.0.1", () => {
  console.log("http://127.0.0.1:" + port);
});
