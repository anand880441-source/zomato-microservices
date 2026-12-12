const express = require('express');
const { addFood, getAllFoods } = require('../controllers/foodController');
const router = express.Router();

router.post('/', addFood)
router.get('/', getAllFoods)


module.exports = router;