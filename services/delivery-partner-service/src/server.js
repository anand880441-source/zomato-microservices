const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { connectDB } = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const assignmentRoutes = require("./routes/assignmentRoutes");
const { connectRabbitMQ } = require("./rabbitmq/connection");
const startConsumer = require("./rabbitmq/consumer");

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/delivery/auth", authRoutes);
app.use("/api/delivery", assignmentRoutes);

app.get("/health", (req, res) => {
  return res.status(200).json({
    service: "delivery-partner-service",
    status: "OK",
  });
});

const PORT = process.env.PORT || 5003;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Delivery Partner Service running on port ${PORT}`);
  });

  connectRabbitMQ(startConsumer).catch((error) => {
    console.error("RabbitMQ startup error:", error.message);
  });
};

startServer();
