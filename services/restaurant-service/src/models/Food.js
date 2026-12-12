const mongoose = require("mongoose");

const foodSchema = new mongoose.Schema(
  {
    restaurantId: {
      type: mongoose.Schema.Types.ObjectId,

      ref: "Restaurant",

      required: true,
    },

    registrationId: {
      type: String,
      required: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    price: {
      type: Number,
      required: true,
      min: 0,
    },
  },

  {
    timestamps: true,
  },
);

module.exports = mongoose.model("Food", foodSchema);
