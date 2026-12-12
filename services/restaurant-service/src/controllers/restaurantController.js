const Restaurant = require("../models/Restaurant");
const Food = require("../models/Food");

const createRestaurant = async (req, res) => {
  try {
    const { registrationId, name, address } = req.body;

    if (!registrationId || !name || !address) {
      return res.status(400).json({
        success: false,
        message: "All fields are required!",
      });
    }

    const cleanId = registrationId.trim().toLowerCase();

    const existingRestaurant = await Restaurant.findOne({
      registrationId: cleanId,
    });

    if (existingRestaurant) {
      return res.status(409).json({
        success: false,
        message: "Restaurant already exists with this registrationId!",
      });
    }

    const newRestaurant = new Restaurant({
      registrationId: cleanId,
      name,
      address,
    });

    await newRestaurant.save();

    return res.status(201).json({
      success: true,
      message: "Restaurant created successfully!",
      restaurant: newRestaurant,
    });
  } catch (error) {
    console.error("Error creating restaurant:", error);
    return res.status(500).json({
      success: false,
      message: "Something went wrong!",
    });
  }
};

const getRestaurants = async (req, res) => {
  try {
    const { registrationId } = req.query;

    if (registrationId) {
      const cleanId = registrationId.trim().toLowerCase();

      const restaurant = await Restaurant.findOne({
        registrationId: cleanId,
      });

      if (!restaurant) {
        return res.status(404).json({
          success: false,
          message: `No restaurant found with registrationId: ${cleanId}`,
        });
      }

      return res.status(200).json({
        success: true,
        message: "Restaurant found!",
        restaurant,
      });
    }

    const restaurants = await Restaurant.find().sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      restaurants,
    });
  } catch (error) {
    console.error("Error fetching restaurants:", error);
    return res.status(500).json({
      success: false,
      message: "Something went wrong!",
    });
  }
};

const deleteRestaurant = async (req, res) => {
  try {
    const { registrationId } = req.query;

    if (!registrationId) {
      return res.status(400).json({
        success: false,
        message: "registrationId is required!",
      });
    }

    const cleanId = registrationId.trim().toLowerCase();

    const restaurant = await Restaurant.findOneAndDelete({
      registrationId: cleanId,
    });

    if (!restaurant) {
      return res.status(404).json({
        success: false,
        message: `No restaurant found with registrationId: ${cleanId}`,
      });
    }

    const removedFoods = await Food.deleteMany({ registrationId: cleanId });

    return res.status(200).json({
      success: true,
      message: "Restaurant deleted successfully!",
      restaurant,
      removedFoods: removedFoods.deletedCount,
    });
  } catch (error) {
    console.error("Error deleting restaurant:", error);
    return res.status(500).json({
      success: false,
      message: "Something went wrong!",
    });
  }
};

module.exports = { createRestaurant, getRestaurants, deleteRestaurant };
