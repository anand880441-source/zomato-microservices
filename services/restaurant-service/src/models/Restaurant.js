const mongoose = require("mongoose");

const restaurantSchema = new mongoose.Schema(
  {   
    name: {
      type: String,
      required: true,
      trim: true,
    },
    
    address: {
      type: String,
      required: true,
      trim: true,
    },

    registrationId: {
      type: String,
      unique: true,
      required: true,
      trim: true,
      validate: {
        validator: function (value) {
          return value === value.toLowerCase();
        },
        message: "registrationId must be in lowercase only!",
      },
    }
  },

  {
    timestamps: true,
  },
);

module.exports = mongoose.model("Restaurant", restaurantSchema);
