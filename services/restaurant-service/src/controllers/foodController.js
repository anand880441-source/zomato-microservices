const Food = require("../models/Food");
const Restaurant = require("../models/Restaurant");

const addFood = async (req, res) => {
  try {
    const { registrationId, name, price } = req.body;

    if (!registrationId || !name || price === undefined || price === null) {
      return res.status(400).json({
        success: false,
        message: "All fields are required!",
      });
    }

    const numericPrice = Number(price);

    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      return res.status(400).json({
        success: false,
        message: "Price must be a positive number!",
      });
    }

    const cleanId = registrationId.trim().toLowerCase();

    const validRestaurant = await Restaurant.findOne({
      registrationId: cleanId,
    });

    if (!validRestaurant) {
      return res.status(404).json({
        success: false,
        message: "Restaurant not found, please enter a valid registrationId.",
      });
    }

    const newFood = new Food({
      restaurantId: validRestaurant._id,
      registrationId: cleanId,
      name,
      price: numericPrice,
    });

    await newFood.save();

    return res.status(201).json({
      success: true,
      message: "New food added successfully!",
      food: newFood,
    });
  } catch (err) {
    console.error("Error adding food:", err);
    return res.status(500).json({
      success: false,
      message: "Something went wrong!",
    });
  }
};

const getAllFoods = async (req, res) => {
  try {
    const { registrationId } = req.query;

    if (!registrationId) {
      return res.status(400).json({
        success: false,
        message: "registrationId is required!",
      });
    }

    const cleanId = registrationId.trim().toLowerCase();

    const foods = await Food.find({ registrationId: cleanId });

    return res.status(200).json({
      success: true,
      message: foods.length === 0 ? "No food found for this restaurant." : "Foods found!",
      foods,
    });
  } catch (err) {
    console.error("Error fetching foods:", err);
    return res.status(500).json({
      success: false,
      message: "Something went wrong!",
    });
  }
};

module.exports = { addFood, getAllFoods };
