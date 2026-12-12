const amqp = require("amqplib");

let channel;
let isConnecting = false;
let reconnectTimer = null;

const ORDER_EVENTS_QUEUE = "order_events";
const DELIVERY_ORDER_EVENTS_QUEUE = "delivery_order_events";
const DELIVERY_STATUS_EVENTS_QUEUE = "delivery_status_events";

const QUEUES = [
  ORDER_EVENTS_QUEUE,
  DELIVERY_ORDER_EVENTS_QUEUE,
  DELIVERY_STATUS_EVENTS_QUEUE,
];

const RECONNECT_DELAY_MS = 5000;

const scheduleReconnect = (onConnected) => {
  if (reconnectTimer) {
    return;
  }

  console.log(
    `Retrying RabbitMQ connection in ${RECONNECT_DELAY_MS / 1000}s...`,
  );

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;

    connect(onConnected);
  }, RECONNECT_DELAY_MS);
};

const connect = async (onConnected) => {
  if (isConnecting || channel) {
    return;
  }

  isConnecting = true;

  let connection;

  try {
    connection = await amqp.connect(process.env.RABBITMQ_URL);

    connection.on("error", (error) => {
      console.error("RabbitMQ connection error:", error.message);
    });

    connection.on("close", () => {
      channel = null;
      isConnecting = false;

      console.error("RabbitMQ connection closed.");

      scheduleReconnect(onConnected);
    });

    const newChannel = await connection.createChannel();

    newChannel.on("error", (error) => {
      console.error("RabbitMQ channel error:", error.message);
    });

    for (const queue of QUEUES) {
      await newChannel.assertQueue(queue, {
        durable: true,
      });
    }

    channel = newChannel;
    isConnecting = false;

    console.log("User Order Service connected to RabbitMQ");

    if (onConnected) {
      onConnected();
    }
  } catch (error) {
    isConnecting = false;

    console.error("RabbitMQ connection failed:", error.message);

    if (connection) {
      try {
        await connection.close();
      } catch (closeError) {
        console.error("RabbitMQ cleanup failed:", closeError.message);
      }
    }

    scheduleReconnect(onConnected);
  }
};

const connectRabbitMQ = async (onConnected) => {
  await connect(onConnected);
};

const getChannel = () => channel;

module.exports = {
  connectRabbitMQ,
  getChannel,
  ORDER_EVENTS_QUEUE,
  DELIVERY_ORDER_EVENTS_QUEUE,
  DELIVERY_STATUS_EVENTS_QUEUE,
};
