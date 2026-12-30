const fs = require("fs"),
  http = require("http"),
  path = require("path");
exports.serve = () =>
  new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const name = decodeURIComponent(req.url.split("?")[0]);
      const file = path.join(
        process.cwd(),
        "app/src/main/assets",
        name === "/" ? "index.html" : name,
      );
      try {
        const ext = path.extname(file);
        res.setHeader(
          "Content-Type",
          {
            ".js": "application/javascript",
            ".css": "text/css",
            ".json": "application/json",
            ".jpg": "image/jpeg",
            ".png": "image/png",
            ".html": "text/html",
          }[ext] || "application/octet-stream",
        );
        res.end(fs.readFileSync(file));
      } catch (e) {
        res.statusCode = 404;
        res.end();
      }
    });
    server.listen(0, "127.0.0.1", () =>
      resolve({ server, url: "http://127.0.0.1:" + server.address().port }),
    );
  });
exports.launchOptions = {
  headless: true,
  ...(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : {}),
  args: process.platform === "linux" ? ["--no-sandbox", "--no-zygote", "--single-process"] : [],
};
