const express = require("express");
const {
  createRestaurant,
  getRestaurants,
  deleteRestaurant,
} = require("../controllers/restaurantController");
const router = express.Router();

router.post("/", createRestaurant);
router.get("/", getRestaurants);
router.delete("/", deleteRestaurant);

module.exports = router;