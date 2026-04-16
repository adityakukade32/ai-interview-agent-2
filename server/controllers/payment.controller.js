import Payment from "../models/payment.model.js";
import User from "../models/user.model.js";
import razorpay from "../services/razorpay.service.js";
import crypto from "crypto"
import genToken from "../config/token.js";
import mongoose from "mongoose";

const getCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
};

export const createOrder = async (req,res) => {
    try {
        const {planId, amount, credits} = req.body;
          if (!amount || !credits || !planId) {
      return res.status(400).json({ message: "Invalid plan data" });
    }

     const options = {
      amount: amount * 100, // convert to paise
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
    };

    const order = await razorpay.orders.create(options)

    if (mongoose.Types.ObjectId.isValid(req.userId)) {
      await Payment.create({
        userId: req.userId,
        planId,
        amount,
        credits,
        razorpayOrderId: order.id,
        status: "created",
      });
    }

    return res.json(order);

    
    } catch (error) {
        const errorMessage =
            error?.error?.description ||
            error?.description ||
            error?.message ||
            "Unable to create Razorpay order"
         return res.status(500).json({message:errorMessage})
    }
}


export const verifyPayment = async (req,res) => {
    try {
        const {razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature} = req.body

      const body = razorpay_order_id + "|" + razorpay_payment_id;

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest("hex");

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({ message: "Invalid payment signature" });
    }

    // Temporary user flow when DB is unavailable.
    if (req.authUser?.isTemporary || !mongoose.Types.ObjectId.isValid(req.userId)) {
      const creditsToAdd = Number(req.body.credits || 0);
      if (!creditsToAdd) {
        return res.status(400).json({ message: "credits are required for temporary users" });
      }
      const updatedUser = {
        ...req.authUser,
        credits: Number(req.authUser?.credits || 0) + creditsToAdd,
        isTemporary: true,
      };
      const token = await genToken(req.userId, updatedUser);
      res.cookie("token", token, getCookieOptions());
      return res.json({
        success: true,
        message: "Payment verified and credits added",
        user: updatedUser,
      });
    }

    const payment = await Payment.findOne({
      razorpayOrderId: razorpay_order_id,
    });

    if (!payment) {
      return res.status(404).json({ message: "Payment not found" });
    }

    if (payment.status === "paid") {
      return res.json({ message: "Already processed" });
    }

    payment.status = "paid";
    payment.razorpayPaymentId = razorpay_payment_id;
    await payment.save();

    const updatedUser = await User.findByIdAndUpdate(payment.userId, {
      $inc: { credits: payment.credits }
    },{new:true});

    res.json({
      success: true,
      message: "Payment verified and credits added",
      user: updatedUser,
    });

    } catch (error) {
        const errorMessage =
            error?.error?.description ||
            error?.description ||
            error?.message ||
            "Unable to verify Razorpay payment"
         return res.status(500).json({message:errorMessage})
    }
}

export const testPaymentSuccess = async (req,res) => {
    try {
      const { planId, amount, credits } = req.body

      if (!planId || !amount || !credits) {
        return res.status(400).json({ message: "Invalid plan data" })
      }

      const fakeOrderId = `fake_order_${Date.now()}`
      const fakePaymentId = `fake_pay_${Date.now()}`

      let updatedUser;
      if (req.authUser?.isTemporary || !mongoose.Types.ObjectId.isValid(req.userId)) {
        updatedUser = {
          ...req.authUser,
          credits: Number(req.authUser?.credits || 0) + Number(credits),
          isTemporary: true,
        };
        const token = await genToken(req.userId, updatedUser);
        res.cookie("token", token, getCookieOptions());
      } else {
        await Payment.create({
          userId: req.userId,
          planId,
          amount,
          credits,
          razorpayOrderId: fakeOrderId,
          razorpayPaymentId: fakePaymentId,
          status: "paid",
        })

        updatedUser = await User.findByIdAndUpdate(
          req.userId,
          { $inc: { credits } },
          { new: true }
        )
      }

      return res.status(200).json({
        success: true,
        message: "Test payment marked successful and credits added",
        user: updatedUser,
        paymentId: fakePaymentId,
      })
    } catch (error) {
      return res.status(500).json({ message: error?.message || "Test payment failed" })
    }
}