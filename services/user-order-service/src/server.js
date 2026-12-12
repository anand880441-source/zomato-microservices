const express = require("express");
const dotenv = require("dotenv");
const { connectDB } = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const orderRoutes = require("./routes/orderRoutes");
const { connectRabbitMQ } = require("./rabbitmq/connection");
const startConsumer = require("./rabbitmq/consumer");

dotenv.config();

const app = express();

app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);

app.get("/health", (req, res) => {
  return res.status(200).json({
    service: "user-order-service",
    status: "OK",
  });
});

const PORT = process.env.PORT || 5001;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`User & Order Service running on port ${PORT}`);
  });

  connectRabbitMQ(startConsumer).catch((error) => {
    console.error("RabbitMQ startup error:", error.message);
  });
};

startServer();
