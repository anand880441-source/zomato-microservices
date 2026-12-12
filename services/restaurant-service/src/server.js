const express = require("express");
const dotenv = require("dotenv");
const { connectDB } = require("./config/db");
const restaurantRoutes = require("./routes/restaurantRoutes");
const foodRoutes = require("./routes/foodRoutes");
const orderValidationRoutes = require("./routes/orderValidationRoutes");
const { connectRabbitMQ } = require("./rabbitmq/connection");
const startConsumer = require("./rabbitmq/consumer");

dotenv.config();

const app = express();

app.use(express.json());

app.use(["/api/restaurant", "/api/restaurants"], restaurantRoutes);
app.use("/api/food", foodRoutes);
app.use("/internal/restaurants", orderValidationRoutes);

app.get("/health", (req, res) => {
  return res.status(200).json({
    service: "restaurant-service",
    status: "OK",
  });
});

const PORT = process.env.PORT || 5002;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Restaurant Service running on port ${PORT}`);
  });

  connectRabbitMQ(startConsumer).catch((error) => {
    console.error("RabbitMQ startup error:", error.message);
  });
};

startServer();
