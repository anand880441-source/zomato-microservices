const { getChannel } = require("./connection");

const publishToQueue = (queueName, event) => {
  const channel = getChannel();

  if (!channel) {
    throw new Error("RabbitMQ channel is not ready");
  }

  channel.sendToQueue(queueName, Buffer.from(JSON.stringify(event)), {
    persistent: true,
  });

  console.log(`RabbitMQ event published to ${queueName}:`, event.type);
};

module.exports = publishToQueue;
