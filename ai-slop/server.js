const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Xendit API Key for payments
const XENDIT_API_KEY = "sk_test_paste_your_xendit_key_here_123456";

app.use(express.json());
app.use(express.static('public'));

// Sample cottages data
let cottages = [
  { id: 1, name: "Deluxe Beach Cottage", price: 1500, capacity: 6, image: "https://images.unsplash.com/photo-1499793983690-e29da59ef1c2" },
  { id: 2, name: "Family Cottage", price: 2000, capacity: 10, image: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e" },
  { id: 3, name: "Premium Villa", price: 3500, capacity: 4, image: "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4" }
];

let bookings = [];

// Get all cottages
app.get('/api/cottages', (req, res) => {
  res.json(cottages);
});

// Get all bookings
app.get('/api/bookings', (req, res) => {
  res.json(bookings);
});

// Create a booking
app.post('/api/bookings', (req, res) => {
  const { cottageId, unitId, name, checkIn, checkOut, guests, totalPrice } = req.body;
  const id = cottageId || unitId;

  // Validate required fields
  if (!id || !checkIn || !checkOut) {
    return res.status(400).json({ success: false, message: "Please fill in all required fields" });
  }

  // Check if cottage is available
  const isBooked = bookings.find(b => b.cottageId == id && b.checkIn == checkIn);
  if (isBooked) {
    return res.json({ success: false, message: "Sorry, this cottage is already booked!" });
  }

  const booking = {
    id: bookings.length + 1,
    cottageId: id,
    name: name,
    checkIn: checkIn,
    checkOut: checkOut,
    guests: guests,
    totalPrice: totalPrice,
    status: "confirmed"
  };

  bookings.push(booking);
  res.json({ success: true, message: "Booking confirmed!", booking: booking });
});

// Delete a booking
app.delete('/api/bookings/:id', (req, res) => {
  bookings = bookings.filter(b => b.id != req.params.id);
  res.json({ success: true, message: "Booking deleted" });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
