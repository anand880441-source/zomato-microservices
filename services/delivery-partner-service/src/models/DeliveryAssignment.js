const mongoose = require("mongoose");

const assignmentItemSchema = new mongoose.Schema(
  {
    foodId: {
      type: String,
      required: true,
    },

    name: {
      type: String,
      required: true,
    },

    price: {
      type: Number,
      required: true,
    },

    quantity: {
      type: Number,
      required: true,
    },

    subtotal: {
      type: Number,
      required: true,
    },
  },
  {
    _id: false,
  },
);

const deliveryAssignmentSchema = new mongoose.Schema(
  {
    orderId: {
      type: Number,
      required: true,
      unique: true,
    },

    restaurantId: {
      type: String,
      required: true,
    },

    items: {
      type: [assignmentItemSchema],
      default: [],
    },

    totalAmount: {
      type: Number,
      required: true,
    },

    deliveryAddress: {
      type: String,
      required: true,
    },

    status: {
      type: String,
      enum: ["AVAILABLE", "ACCEPTED", "PICKED_UP", "DELIVERED"],
      default: "AVAILABLE",
    },

    partnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "DeliveryPartner",
      default: null,
    },

    partnerName: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("DeliveryAssignment", deliveryAssignmentSchema);
