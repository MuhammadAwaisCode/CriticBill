import { createServer } from "../src/server.mjs";
import { config } from "../src/config.mjs";
const server = createServer(config());
export default function handler(req, res) {
  server.emit("request", req, res);
}
