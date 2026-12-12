require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { createProxyMiddleware } = require("http-proxy-middleware");

const app = express();

app.use(cors());

app.get("/health", (req, res) => {
  return res.json({
    service: "api-gateway",
    status: "OK",
  });
});

const createServiceProxy = (target, pathPrefixes) =>
  createProxyMiddleware({
    target,
    changeOrigin: true,
    proxyTimeout: 120000,
    pathFilter: (path) => pathPrefixes.some((prefix) => path.startsWith(prefix)),
  });

app.use(
  createServiceProxy(process.env.USER_ORDER_SERVICE_URL, [
    "/api/auth",
    "/api/orders",
  ]),
);

app.use(
  createServiceProxy(process.env.RESTAURANT_SERVICE_URL, [
    "/api/restaurant",
    "/api/restaurants",
    "/api/food",
  ]),
);

app.use(
  createServiceProxy(process.env.DELIVERY_PARTNER_SERVICE_URL, [
    "/api/delivery",
  ]),
);

const PORT = process.env.PORT || 4000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`API Gateway running on port ${PORT}`);
});
