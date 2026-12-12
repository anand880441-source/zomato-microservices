const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const DeliveryPartner = require("../models/DeliveryPartner");

const register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "All fields are required!",
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const partnerExists = await DeliveryPartner.findOne({
      email: cleanEmail,
    });

    if (partnerExists) {
      return res.status(400).json({
        success: false,
        message: "Delivery partner already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const partner = await DeliveryPartner.create({
      name,
      email: cleanEmail,
      password: hashedPassword,
    });

    return res.status(201).json({
      success: true,
      message: "Delivery partner registered successfully",
      partner: {
        id: partner._id,
        name: partner.name,
        email: partner.email,
        isOnline: partner.isOnline,
      },
    });
  } catch (err) {
    console.error("Delivery partner registration failed:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "All fields are required!",
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const partner = await DeliveryPartner.findOne({ email: cleanEmail });

    if (!partner) {
      return res.status(400).json({
        success: false,
        message: "Delivery partner does not exist",
      });
    }

    const isMatch = await bcrypt.compare(password, partner.password);

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    const token = jwt.sign(
      { id: partner._id, role: "partner" },
      process.env.JWT_SECRET,
      { expiresIn: "1h" },
    );

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      partner: {
        id: partner._id,
        name: partner.name,
        email: partner.email,
        isOnline: partner.isOnline,
        totalDeliveries: partner.totalDeliveries,
      },
    });
  } catch (err) {
    console.error("Delivery partner login failed:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports = { register, login };
