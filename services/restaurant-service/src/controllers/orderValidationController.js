const mongoose = require("mongoose");
const Restaurant = require("../models/Restaurant");
const Food = require("../models/Food");

const validateOrder = async (req, res) => {
  try {
    const { restaurantId, items } = req.body;

    if (!restaurantId || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "restaurantId and items are required.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(restaurantId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid restaurant ID.",
      });
    }

    for (const item of items) {
      if (
        !item.foodId ||
        !mongoose.Types.ObjectId.isValid(item.foodId) ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Each item must have a valid foodId and positive integer quantity.",
        });
      }
    }

    const restaurant = await Restaurant.findById(restaurantId);

    if (!restaurant) {
      return res.status(404).json({
        success: false,
        message: "Restaurant not found.",
      });
    }

    const quantityMap = new Map();

    for (const item of items) {
      const foodId = item.foodId.toString();
      const previousQuantity = quantityMap.get(foodId) || 0;
      quantityMap.set(foodId, previousQuantity + item.quantity);
    }

    const foodIds = [...quantityMap.keys()];

    const foods = await Food.find({
      _id: { $in: foodIds },
      $or: [
        { restaurantId: restaurant._id },
        { registrationId: restaurant.registrationId },
      ],
    });

    if (foods.length !== foodIds.length) {
      return res.status(400).json({
        success: false,
        message: "One or more food items are invalid or do not belong to this restaurant.",
      });
    }

    const verifiedItems = foods.map((food) => {
      const quantity = quantityMap.get(food._id.toString());

      return {
        foodId: food._id,
        name: food.name,
        price: food.price,
        quantity,
        subtotal: food.price * quantity,
      };
    });

    const totalAmount = verifiedItems.reduce(
      (total, item) => total + item.subtotal,
      0
    );


    return res.status(200).json({
      success: true,
      message: "Order validated successfully.",
      restaurant: {
        restaurantId: restaurant._id,
        name: restaurant.name,
      },
      items: verifiedItems,
      totalAmount,
    });

  } catch (error) {
    console.error("Order validation error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while validating the order.",
    });
  }
};

module.exports = { validateOrder };
