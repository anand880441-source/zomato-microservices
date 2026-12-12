const { getChannel, DELIVERY_STATUS_EVENTS_QUEUE } = require("./connection");
const { pool } = require("../config/db");

const PREVIOUS_ORDER_STATUS = {
  ACCEPTED: "PLACED",
  PICKED_UP: "ACCEPTED",
  DELIVERED: "PICKED_UP",
};

const handleDeliveryStatusEvent = async (event) => {
  if (event.type !== "DELIVERY_STATUS_UPDATED") {
    console.log("Ignored event:", event.type);
    return;
  }

  const previousStatus = PREVIOUS_ORDER_STATUS[event.status];

  if (!previousStatus) {
    console.log("Ignored unknown delivery status:", event.status);
    return;
  }

  const result = await pool.query(
    `UPDATE orders
     SET status = $1
     WHERE id = $2 AND status = $3
     RETURNING id`,
    [event.status, event.orderId, previousStatus],
  );

  if (result.rows.length === 0) {
    console.log(
      `Order ${event.orderId} not updated (expected status was ${previousStatus})`,
    );
    return;
  }

  console.log(`Order ${event.orderId} status updated to ${event.status}`);
};

const startConsumer = () => {
  const channel = getChannel();

  if (!channel) {
    throw new Error("RabbitMQ channel is not ready");
  }

  channel.consume(DELIVERY_STATUS_EVENTS_QUEUE, async (message) => {
    if (!message) {
      return;
    }

    try {
      const event = JSON.parse(message.content.toString());

      await handleDeliveryStatusEvent(event);

      channel.ack(message);
    } catch (error) {
      console.error("Delivery status event failed:", error.message);

      channel.nack(message, false, false);
    }
  });

  console.log("User Order Service listening for delivery status events");
};

module.exports = startConsumer;
