const { pool } = require("../config/db");
const publishToQueue = require("../rabbitmq/publisher");
const {
  ORDER_EVENTS_QUEUE,
  DELIVERY_ORDER_EVENTS_QUEUE,
} = require("../rabbitmq/connection");

const createOrder = async (req, res) => {
  try {
    const userId = req.user.id;

    const { restaurantId, items, deliveryAddress } = req.body;

    if (!restaurantId || !items || !deliveryAddress) {
      return res.status(400).json({
        success: false,
        message: "All fields are required!",
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please add at least one food item!",
      });
    }

    const user = await pool.query("SELECT id FROM users WHERE id = $1", [
      userId,
    ]);

    if (user.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found!",
      });
    }

    let response;

    try {
      response = await fetch(
        `${process.env.RESTAURANT_SERVICE_URL}/internal/restaurants/validate-order`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-internal-api-key": process.env.INTERNAL_API_KEY || "",
          },
          body: JSON.stringify({
            restaurantId,
            items,
          }),
          signal: AbortSignal.timeout(90000),
        },
      );
    } catch (error) {
      return res.status(503).json({
        success: false,
        message: "Restaurant service is unavailable. Please try again.",
      });
    }

    const restaurantData = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        message: restaurantData.message,
      });
    }

    const verifiedItems = restaurantData.items;
    const totalAmount = restaurantData.totalAmount;

    const newOrder = await pool.query(
      `INSERT INTO orders
      (user_id, restaurant_id, items, total_amount, delivery_address, status)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *`,
      [
        userId,
        restaurantId,
        JSON.stringify(verifiedItems),
        totalAmount,
        deliveryAddress,
        "PLACED",
      ],
    );

    const order = newOrder.rows[0];

    const orderPlacedEvent = {
      type: "ORDER_PLACED",
      orderId: order.id,
      restaurantId: order.restaurant_id,
      items: verifiedItems,
      totalAmount: order.total_amount,
      deliveryAddress: order.delivery_address,
    };

    try {
      publishToQueue(ORDER_EVENTS_QUEUE, orderPlacedEvent);
      publishToQueue(DELIVERY_ORDER_EVENTS_QUEUE, orderPlacedEvent);
    } catch (error) {
      console.error("Order event publishing failed:", error.message);
    }

    return res.status(201).json({
      success: true,
      message: "Order created successfully!",
      order,
    });
  } catch (err) {
    console.error("Create order error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error!",
    });
  }
};

const getMyOrders = async (req, res) => {
  try {
    const orders = await pool.query(
      "SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC",
      [req.user.id],
    );

    return res.status(200).json({
      success: true,
      orders: orders.rows,
    });
  } catch (err) {
    console.error("Get orders error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error!",
    });
  }
};

const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order id!",
      });
    }

    const result = await pool.query(
      "SELECT * FROM orders WHERE id = $1 AND user_id = $2",
      [id, req.user.id],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Order not found!",
      });
    }

    return res.status(200).json({
      success: true,
      order: result.rows[0],
    });
  } catch (err) {
    console.error("Get order error:", err);
    return res.status(500).json({
      success: false,
      message: "Internal server error!",
    });
  }
};

module.exports = { createOrder, getMyOrders, getOrderById };
