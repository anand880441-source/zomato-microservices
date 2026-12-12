const express = require("express");
const internalAuth = require("../middleware/internalAuth");
const { validateOrder } = require("../controllers/orderValidationController");

const router = express.Router();

router.post("/validate-order", internalAuth, validateOrder);

module.exports = router;
