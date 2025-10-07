// ==================== package.json ====================
/*
{
  "name": "mini-ecommerce-api",
  "version": "1.0.0",
  "description": "Mini E-Commerce Backend API",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "dev": "nodemon server.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "mysql2": "^3.6.0",
    "cors": "^2.8.5",
    "dotenv": "^16.3.1",
    "bcryptjs": "^2.4.3",
    "jsonwebtoken": "^9.0.2",
    "multer": "^1.4.5-lts.1"
  },
  "devDependencies": {
    "nodemon": "^3.0.1"
  }
}
*/

// ==================== .env ====================
/*
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=
DB_NAME=mini_ecommerce
PORT=5000
JWT_SECRET=your_secret_key_here
*/

// ==================== server.js ====================
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads'));

// Database Connection Pool
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Multer setup untuk upload gambar
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});
const upload = multer({ storage });

// Auth Middleware
const authMiddleware = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).json({ message: 'Token tidak ditemukan' });
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = decoded.userId;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Token tidak valid' });
  }
};

// ==================== AUTH ROUTES ====================

// Register
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    
    // Cek email sudah ada atau belum
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(400).json({ message: 'Email sudah terdaftar' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Insert user baru
    const [result] = await pool.query(
      'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
      [name, email, hashedPassword]
    );

    res.status(201).json({ message: 'Registrasi berhasil', userId: result.insertId });
  } catch (error) {
    res.status(500).json({ message: 'Error saat registrasi', error: error.message });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    // Cari user
    const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    if (users.length === 0) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

    const user = users[0];
    
    // Verify password
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

    // Generate token
    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '24h' });

    res.json({ 
      message: 'Login berhasil', 
      token, 
      user: { id: user.id, name: user.name, email: user.email }
    });
  } catch (error) {
    res.status(500).json({ message: 'Error saat login', error: error.message });
  }
});

// ==================== PRODUCT ROUTES ====================

// GET all products (dengan pagination)
app.get('/api/products', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    const [products] = await pool.query(
      'SELECT * FROM products ORDER BY created_at DESC LIMIT ? OFFSET ?',
      [limit, offset]
    );

    const [countResult] = await pool.query('SELECT COUNT(*) as total FROM products');
    const total = countResult[0].total;

    // 🔥 Tambahin prefix URL biar frontend bisa akses
    const productsWithUrl = products.map(p => ({
      ...p,
      image: p.image ? `${req.protocol}://${req.get('host')}/uploads/${p.image}` : null
    }));

    res.json({
      products: productsWithUrl,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Error mengambil produk', error: error.message });
  }
});

// GET single product
app.get('/api/products/:id', async (req, res) => {
  try {
    const [products] = await pool.query('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (products.length === 0) {
      return res.status(404).json({ message: 'Produk tidak ditemukan' });
    }
    res.json(products[0]);
  } catch (error) {
    res.status(500).json({ message: 'Error mengambil produk', error: error.message });
  }
});

// PUT update product
app.put('/api/products/:id', authMiddleware, upload.single('image'), async (req, res) => {
  try {
    const { name, description, price, stock } = req.body;
    const image = req.file ? req.file.filename : req.body.existingImage;

    await pool.query(
      'UPDATE products SET name = ?, description = ?, price = ?, stock = ?, image = ? WHERE id = ?',
      [name, description, price, stock, image, req.params.id]
    );

    res.json({ message: 'Produk berhasil diupdate' });
  } catch (error) {
    res.status(500).json({ message: 'Error update produk', error: error.message });
  }
});

// DELETE product
app.delete('/api/products/:id', authMiddleware, async (req, res) => {
  try {
    await pool.query('DELETE FROM products WHERE id = ?', [req.params.id]);
    res.json({ message: 'Produk berhasil dihapus' });
  } catch (error) {
    res.status(500).json({ message: 'Error hapus produk', error: error.message });
  }
});

// ==================== CART ROUTES ====================

// GET cart items
app.get('/api/cart', authMiddleware, async (req, res) => {
  try {
    const [items] = await pool.query(
      `SELECT c.id, c.quantity, p.id as product_id, p.name, p.price, p.image, 
              (c.quantity * p.price) as subtotal
       FROM cart c
       JOIN products p ON c.product_id = p.id
       WHERE c.user_id = ?`,
      [req.userId]
    );

    const total = items.reduce((sum, item) => sum + parseFloat(item.subtotal), 0);

    res.json({ items, total });
  } catch (error) {
    res.status(500).json({ message: 'Error mengambil keranjang', error: error.message });
  }
});

// POST add to cart
app.post('/api/cart/add', authMiddleware, async (req, res) => {
  try {
    const { product_id, quantity } = req.body;

    // Cek stok produk
    const [products] = await pool.query('SELECT stock FROM products WHERE id = ?', [product_id]);
    if (products.length === 0) {
      return res.status(404).json({ message: 'Produk tidak ditemukan' });
    }
    if (products[0].stock < quantity) {
      return res.status(400).json({ message: 'Stok tidak cukup' });
    }

    // Cek apakah produk sudah ada di cart
    const [existing] = await pool.query(
      'SELECT id, quantity FROM cart WHERE user_id = ? AND product_id = ?',
      [req.userId, product_id]
    );

    if (existing.length > 0) {
      // Update quantity
      await pool.query(
        'UPDATE cart SET quantity = quantity + ? WHERE id = ?',
        [quantity, existing[0].id]
      );
    } else {
      // Insert baru
      await pool.query(
        'INSERT INTO cart (user_id, product_id, quantity) VALUES (?, ?, ?)',
        [req.userId, product_id, quantity]
      );
    }

    res.json({ message: 'Produk berhasil ditambahkan ke keranjang' });
  } catch (error) {
    res.status(500).json({ message: 'Error menambah ke keranjang', error: error.message });
  }
});

// PUT update cart quantity
app.put('/api/cart/:id', authMiddleware, async (req, res) => {
  try {
    const { quantity } = req.body;
    await pool.query(
      'UPDATE cart SET quantity = ? WHERE id = ? AND user_id = ?',
      [quantity, req.params.id, req.userId]
    );
    res.json({ message: 'Keranjang berhasil diupdate' });
  } catch (error) {
    res.status(500).json({ message: 'Error update keranjang', error: error.message });
  }
});

// DELETE cart item
app.delete('/api/cart/:id', authMiddleware, async (req, res) => {
  try {
    await pool.query('DELETE FROM cart WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
    res.json({ message: 'Item berhasil dihapus dari keranjang' });
  } catch (error) {
    res.status(500).json({ message: 'Error hapus item', error: error.message });
  }
});

// ==================== CHECKOUT & TRANSACTION ====================

// POST checkout
app.post('/api/checkout', authMiddleware, async (req, res) => {
  const connection = await pool.getConnection();
  
  try {
    await connection.beginTransaction();

    // Ambil data cart
    const [cartItems] = await connection.query(
      `SELECT c.product_id, c.quantity, p.price, p.stock
       FROM cart c
       JOIN products p ON c.product_id = p.id
       WHERE c.user_id = ?`,
      [req.userId]
    );

    if (cartItems.length === 0) {
      await connection.rollback();
      return res.status(400).json({ message: 'Keranjang kosong' });
    }

    // Hitung total dan cek stok
    let total = 0;
    for (const item of cartItems) {
      if (item.stock < item.quantity) {
        await connection.rollback();
        return res.status(400).json({ message: `Stok produk tidak cukup` });
      }
      total += item.price * item.quantity;
    }

    // Buat transaksi
    const [transactionResult] = await connection.query(
      'INSERT INTO transactions (user_id, total) VALUES (?, ?)',
      [req.userId, total]
    );
    const transactionId = transactionResult.insertId;

    // Insert transaction items dan update stok
    for (const item of cartItems) {
      await connection.query(
        'INSERT INTO transaction_items (transaction_id, product_id, quantity, price, subtotal) VALUES (?, ?, ?, ?, ?)',
        [transactionId, item.product_id, item.quantity, item.price, item.price * item.quantity]
      );

      await connection.query(
        'UPDATE products SET stock = stock - ? WHERE id = ?',
        [item.quantity, item.product_id]
      );
    }

    // Hapus cart
    await connection.query('DELETE FROM cart WHERE user_id = ?', [req.userId]);

    await connection.commit();
    res.json({ message: 'Checkout berhasil', transactionId, total });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ message: 'Error checkout', error: error.message });
  } finally {
    connection.release();
  }
});

// GET transaction history
app.get('/api/transactions', authMiddleware, async (req, res) => {
  try {
    const [transactions] = await pool.query(
      `SELECT t.id, t.total, t.status, t.created_at,
              GROUP_CONCAT(CONCAT(p.name, ' (', ti.quantity, 'x)') SEPARATOR ', ') as items
       FROM transactions t
       LEFT JOIN transaction_items ti ON t.id = ti.transaction_id
       LEFT JOIN products p ON ti.product_id = p.id
       WHERE t.user_id = ?
       GROUP BY t.id
       ORDER BY t.created_at DESC`,
      [req.userId]
    );

    res.json(transactions);
  } catch (error) {
    res.status(500).json({ message: 'Error mengambil riwayat transaksi', error: error.message });
  }
});

// GET transaction detail
app.get('/api/transactions/:id', authMiddleware, async (req, res) => {
  try {
    const [transactions] = await pool.query(
      'SELECT * FROM transactions WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    );

    if (transactions.length === 0) {
      return res.status(404).json({ message: 'Transaksi tidak ditemukan' });
    }

    const [items] = await pool.query(
      `SELECT ti.*, p.name, p.image
       FROM transaction_items ti
       JOIN products p ON ti.product_id = p.id
       WHERE ti.transaction_id = ?`,
      [req.params.id]
    );

    res.json({ ...transactions[0], items });
  } catch (error) {
    res.status(500).json({ message: 'Error mengambil detail transaksi', error: error.message });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});