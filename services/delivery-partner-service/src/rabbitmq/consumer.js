const {
  getChannel,
  DELIVERY_ORDER_EVENTS_QUEUE,
} = require("./connection");
const DeliveryAssignment = require("../models/DeliveryAssignment");

const handleOrderPlacedEvent = async (event) => {
  if (event.type !== "ORDER_PLACED") {
    console.log("Ignored event:", event.type);
    return;
  }

  await DeliveryAssignment.findOneAndUpdate(
    { orderId: event.orderId },
    {
      $setOnInsert: {
        orderId: event.orderId,
        restaurantId: event.restaurantId,
        items: event.items,
        totalAmount: event.totalAmount,
        deliveryAddress: event.deliveryAddress,
        status: "AVAILABLE",
        partnerId: null,
        partnerName: null,
      },
    },
    { upsert: true, new: true },
  );

  console.log(`Delivery assignment ready for order ${event.orderId}`);
};

const startConsumer = () => {
  const channel = getChannel();

  if (!channel) {
    throw new Error("RabbitMQ channel is not ready");
  }

  channel.consume(DELIVERY_ORDER_EVENTS_QUEUE, async (message) => {
    if (!message) {
      return;
    }

    try {
      const event = JSON.parse(message.content.toString());

      await handleOrderPlacedEvent(event);

      channel.ack(message);
    } catch (error) {
      console.error("Order event processing failed:", error.message);

      channel.nack(message, false, false);
    }
  });

  console.log("Delivery Partner Service listening for new orders");
};

module.exports = startConsumer;
