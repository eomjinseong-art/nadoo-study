// In-memory Upstash-style REST mock for local checks. Not used in production.
const http = require("http");

const store = new Map();
const lists = new Map();

function run(command) {
  const [op, ...args] = command;
  const name = String(op).toUpperCase();
  if (name === "GET") return store.has(args[0]) ? store.get(args[0]) : null;
  if (name === "SET") {
    const key = args[0];
    const value = args[1];
    const nx = args.includes("NX");
    if (nx && store.has(key)) return null;
    store.set(key, value);
    return "OK";
  }
  if (name === "INCR") {
    const next = (Number(store.get(args[0])) || 0) + 1;
    store.set(args[0], String(next));
    return next;
  }
  if (name === "DEL") {
    const had = store.delete(args[0]);
    return had ? 1 : 0;
  }
  if (name === "EVAL") {
    const keys = args.slice(2, 2 + Number(args[1]));
    const argv = args.slice(2 + Number(args[1]));
    const cur = store.has(keys[0]) ? store.get(keys[0]) : null;
    const expected = argv[0];
    if ((cur == null && expected === "") || cur === expected) {
      if (cur != null) {
        const list = lists.get(keys[1]) || [];
        list.unshift(cur);
        lists.set(keys[1], list.slice(0, Number(argv[2])));
      }
      store.set(keys[0], argv[1]);
      return 1;
    }
    return 0;
  }
  throw new Error("unsupported " + name);
}

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    try {
      const command = JSON.parse(Buffer.concat(chunks).toString("utf8") || "[]");
      const result = run(command);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ result }));
    } catch (e) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "bad command" }));
    }
  });
});

server.listen(Number(process.env.REDIS_PORT || 43125), "127.0.0.1", () => {
  console.log("mock redis ready");
});
