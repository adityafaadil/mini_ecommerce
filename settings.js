const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log('🚀 Starting Mini E-Commerce Project Setup...\n');

// ==================== BACKEND SETUP ====================
console.log('📦 Creating Backend Project...');

const backendDir = 'mini-ecommerce-backend';

// Create backend directory
if (!fs.existsSync(backendDir)) {
  fs.mkdirSync(backendDir);
  console.log('✅ Backend folder created');
}

// Create uploads directory
const uploadsDir = path.join(backendDir, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
  console.log('✅ Uploads folder created');
}

// Create .env file
const envContent = `DB_HOST=localhost
DB_USER=root
DB_PASSWORD=
DB_NAME=mini_ecommerce
PORT=5000
JWT_SECRET=rahasia_super_aman_12345_ganti_ini_di_production`;

fs.writeFileSync(path.join(backendDir, '.env'), envContent);
console.log('✅ .env file created');

// Create package.json
const packageJson = {
  "name": "mini-ecommerce-backend",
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
};

fs.writeFileSync(
  path.join(backendDir, 'package.json'),
  JSON.stringify(packageJson, null, 2)
);
console.log('✅ package.json created');

// Create server.js
const serverJs = `const express = require('express');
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
    
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(400).json({ message: 'Email sudah terdaftar' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    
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
    
    const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    if (users.length === 0) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

    const user = users[0];
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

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

    res.json({
      products,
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

app.post('/api/products', authMiddleware, upload.single('image'), async (req, res) => {
  try {
    const { name, description, price, stock } = req.body;
    const image = req.file ? req.file.filename : null;

    const [result] = await pool.query(
      'INSERT INTO products (name, description, price, stock, image) VALUES (?, ?, ?, ?, ?)',
      [name, description, price, stock, image]
    );

    res.status(201).json({ message: 'Produk berhasil ditambahkan', productId: result.insertId });
  } catch (error) {
    res.status(500).json({ message: 'Error menambah produk', error: error.message });
  }
});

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

app.delete('/api/products/:id', authMiddleware, async (req, res) => {
  try {
    await pool.query('DELETE FROM products WHERE id = ?', [req.params.id]);
    res.json({ message: 'Produk berhasil dihapus' });
  } catch (error) {
    res.status(500).json({ message: 'Error hapus produk', error: error.message });
  }
});

// ==================== CART ROUTES ====================

app.get('/api/cart', authMiddleware, async (req, res) => {
  try {
    const [items] = await pool.query(
      \`SELECT c.id, c.quantity, p.id as product_id, p.name, p.price, p.image, 
              (c.quantity * p.price) as subtotal
       FROM cart c
       JOIN products p ON c.product_id = p.id
       WHERE c.user_id = ?\`,
      [req.userId]
    );

    const total = items.reduce((sum, item) => sum + parseFloat(item.subtotal), 0);

    res.json({ items, total });
  } catch (error) {
    res.status(500).json({ message: 'Error mengambil keranjang', error: error.message });
  }
});

app.post('/api/cart/add', authMiddleware, async (req, res) => {
  try {
    const { product_id, quantity } = req.body;

    const [products] = await pool.query('SELECT stock FROM products WHERE id = ?', [product_id]);
    if (products.length === 0) {
      return res.status(404).json({ message: 'Produk tidak ditemukan' });
    }
    if (products[0].stock < quantity) {
      return res.status(400).json({ message: 'Stok tidak cukup' });
    }

    const [existing] = await pool.query(
      'SELECT id, quantity FROM cart WHERE user_id = ? AND product_id = ?',
      [req.userId, product_id]
    );

    if (existing.length > 0) {
      await pool.query(
        'UPDATE cart SET quantity = quantity + ? WHERE id = ?',
        [quantity, existing[0].id]
      );
    } else {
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

app.delete('/api/cart/:id', authMiddleware, async (req, res) => {
  try {
    await pool.query('DELETE FROM cart WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
    res.json({ message: 'Item berhasil dihapus dari keranjang' });
  } catch (error) {
    res.status(500).json({ message: 'Error hapus item', error: error.message });
  }
});

// ==================== CHECKOUT & TRANSACTION ====================

app.post('/api/checkout', authMiddleware, async (req, res) => {
  const connection = await pool.getConnection();
  
  try {
    await connection.beginTransaction();

    const [cartItems] = await connection.query(
      \`SELECT c.product_id, c.quantity, p.price, p.stock
       FROM cart c
       JOIN products p ON c.product_id = p.id
       WHERE c.user_id = ?\`,
      [req.userId]
    );

    if (cartItems.length === 0) {
      await connection.rollback();
      return res.status(400).json({ message: 'Keranjang kosong' });
    }

    let total = 0;
    for (const item of cartItems) {
      if (item.stock < item.quantity) {
        await connection.rollback();
        return res.status(400).json({ message: 'Stok produk tidak cukup' });
      }
      total += item.price * item.quantity;
    }

    const [transactionResult] = await connection.query(
      'INSERT INTO transactions (user_id, total) VALUES (?, ?)',
      [req.userId, total]
    );
    const transactionId = transactionResult.insertId;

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

app.get('/api/transactions', authMiddleware, async (req, res) => {
  try {
    const [transactions] = await pool.query(
      \`SELECT t.id, t.total, t.status, t.created_at,
              GROUP_CONCAT(CONCAT(p.name, ' (', ti.quantity, 'x)') SEPARATOR ', ') as items
       FROM transactions t
       LEFT JOIN transaction_items ti ON t.id = ti.transaction_id
       LEFT JOIN products p ON ti.product_id = p.id
       WHERE t.user_id = ?
       GROUP BY t.id
       ORDER BY t.created_at DESC\`,
      [req.userId]
    );

    res.json(transactions);
  } catch (error) {
    res.status(500).json({ message: 'Error mengambil riwayat transaksi', error: error.message });
  }
});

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
      \`SELECT ti.*, p.name, p.image
       FROM transaction_items ti
       JOIN products p ON ti.product_id = p.id
       WHERE ti.transaction_id = ?\`,
      [req.params.id]
    );

    res.json({ ...transactions[0], items });
  } catch (error) {
    res.status(500).json({ message: 'Error mengambil detail transaksi', error: error.message });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(\`✅ Server running on http://localhost:\${PORT}\`);
});`;

fs.writeFileSync(path.join(backendDir, 'server.js'), serverJs);
console.log('✅ server.js created');

// Create database.sql
const databaseSql = `-- Database: mini_ecommerce

CREATE DATABASE IF NOT EXISTS mini_ecommerce;
USE mini_ecommerce;

-- Tabel Users
CREATE TABLE users (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Tabel Products
CREATE TABLE products (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(200) NOT NULL,
    description TEXT,
    price DECIMAL(10, 2) NOT NULL,
    stock INT NOT NULL DEFAULT 0,
    image VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Tabel Cart
CREATE TABLE cart (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    product_id INT NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_product (user_id, product_id)
);

-- Tabel Transactions
CREATE TABLE transactions (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    total DECIMAL(10, 2) NOT NULL,
    status ENUM('pending', 'completed', 'cancelled') DEFAULT 'completed',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Tabel Transaction Items
CREATE TABLE transaction_items (
    id INT PRIMARY KEY AUTO_INCREMENT,
    transaction_id INT NOT NULL,
    product_id INT NOT NULL,
    quantity INT NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    subtotal DECIMAL(10, 2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

-- Sample Data untuk Testing
INSERT INTO products (name, description, price, stock, image) VALUES 
('Laptop Gaming', 'Laptop gaming dengan spesifikasi tinggi', 15000000, 10, 'laptop.jpg'),
('Mouse Wireless', 'Mouse wireless ergonomis', 150000, 50, 'mouse.jpg'),
('Keyboard Mechanical', 'Keyboard mechanical RGB', 800000, 30, 'keyboard.jpg'),
('Headset Gaming', 'Headset gaming dengan mic noise cancelling', 500000, 25, 'headset.jpg'),
('Monitor 24 inch', 'Monitor LED 24 inch Full HD', 2000000, 15, 'monitor.jpg');`;

fs.writeFileSync(path.join(backendDir, 'database.sql'), databaseSql);
console.log('✅ database.sql created');

// Create .gitignore
const gitignore = `node_modules/
.env
uploads/*
!uploads/.gitkeep
*.log`;

fs.writeFileSync(path.join(backendDir, '.gitignore'), gitignore);
console.log('✅ .gitignore created');

// Create README
const readme = `# Mini E-Commerce Backend

## Setup
1. Install dependencies: \`npm install\`
2. Import database.sql ke MySQL
3. Sesuaikan konfigurasi di .env
4. Jalankan server: \`npm run dev\`

## Endpoints
- POST /api/auth/register
- POST /api/auth/login
- GET /api/products
- POST /api/cart/add
- POST /api/checkout
- GET /api/transactions

Server akan jalan di: http://localhost:5000
`;

fs.writeFileSync(path.join(backendDir, 'README.md'), readme);
console.log('✅ README.md created');

console.log('\n✅ Backend setup complete!\n');

// ==================== FRONTEND SETUP ====================
console.log('📦 Setting up Frontend (React)...\n');

try {
  console.log('⏳ Creating React app... (ini butuh beberapa menit)\n');
  execSync('npx create-react-app mini-ecommerce-frontend', { stdio: 'inherit' });
  
  console.log('\n⏳ Installing lucide-react...');
  process.chdir('mini-ecommerce-frontend');
  execSync('npm install lucide-react', { stdio: 'inherit' });
  
  // Create App.js with full frontend code
  const appJs = `import React, { useState, useEffect } from 'react';
import { ShoppingCart, Home, Package, LogIn, LogOut, User, Plus, Minus, Trash2, Check } from 'lucide-react';

const API_BASE = 'http://localhost:5000/api';

const App = () => {
  const [currentPage, setCurrentPage] = useState('products');
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [user, setUser] = useState(null);
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [isLogin, setIsLogin] = useState(true);

  useEffect(() => {
    fetchProducts();
    const savedUser = JSON.parse(localStorage.getItem('user') || 'null');
    if (savedUser) {
      setUser(savedUser);
    }
  }, []);

  const fetchProducts = async () => {
    try {
      setProducts([
        { id: 1, name: 'Laptop Gaming', price: 15000000, stock: 10, image: 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=300&h=300&fit=crop', description: 'Laptop gaming high-end' },
        { id: 2, name: 'Mouse Wireless', price: 150000, stock: 50, image: 'https://images.unsplash.com/photo-1527814050087-3793815479db?w=300&h=300&fit=crop', description: 'Mouse ergonomis' },
        { id: 3, name: 'Keyboard Mechanical', price: 800000, stock: 30, image: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=300&h=300&fit=crop', description: 'Keyboard RGB' },
        { id: 4, name: 'Headset Gaming', price: 500000, stock: 25, image: 'https://images.unsplash.com/photo-1599669454699-248893623440?w=300&h=300&fit=crop', description: 'Headset with mic' },
        { id: 5, name: 'Monitor 24"', price: 2000000, stock: 15, image: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=300&h=300&fit=crop', description: 'Monitor Full HD' }
      ]);
    } catch (error) {
      console.error('Error fetching products:', error);
    }
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    const mockUser = {
      id: 1,
      name: authForm.name || 'Guest User',
      email: authForm.email,
      token: 'mock_token_' + Date.now()
    };
    setUser(mockUser);
    localStorage.setItem('user', JSON.stringify(mockUser));
    setCurrentPage('products');
    setAuthForm({ name: '', email: '', password: '' });
  };

  const handleLogout = () => {
    setUser(null);
    setCart([]);
    localStorage.removeItem('user');
    setCurrentPage('products');
  };

  const addToCart = (product) => {
    if (!user) {
      alert('Silakan login terlebih dahulu');
      setCurrentPage('auth');
      return;
    }

    const existing = cart.find(item => item.product_id === product.id);
    if (existing) {
      setCart(cart.map(item => 
        item.product_id === product.id 
          ? { ...item, quantity: item.quantity + 1 }
          : item
      ));
    } else {
      setCart([...cart, {
        id: Date.now(),
        product_id: product.id,
        name: product.name,
        price: product.price,
        quantity: 1,
        image: product.image
      }]);
    }
  };

  const updateQuantity = (id, delta) => {
    setCart(cart.map(item => {
      if (item.id === id) {
        const newQty = item.quantity + delta;
        return newQty > 0 ? { ...item, quantity: newQty } : item;
      }
      return item;
    }).filter(item => item.quantity > 0));
  };

  const removeFromCart = (id) => {
    setCart(cart.filter(item => item.id !== id));
  };

  const checkout = () => {
    if (cart.length === 0) {
      alert('Keranjang kosong');
      return;
    }
    const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    alert(\`Checkout berhasil! Total: Rp \${total.toLocaleString('id-ID')}\`);
    setCart([]);
    setCurrentPage('products');
  };

  const formatPrice = (price) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(price);
  };

  const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Package className="w-8 h-8 text-blue-600" />
              <h1 className="text-2xl font-bold text-gray-800">Mini E-Commerce</h1>
            </div>
            
            <nav className="flex items-center space-x-4">
              <button
                onClick={() => setCurrentPage('products')}
                className={\`flex items-center space-x-1 px-4 py-2 rounded-lg transition \${
                  currentPage === 'products' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
                }\`}
              >
                <Home className="w-4 h-4" />
                <span>Produk</span>
              </button>
              
              <button
                onClick={() => setCurrentPage('cart')}
                className={\`flex items-center space-x-1 px-4 py-2 rounded-lg transition relative \${
                  currentPage === 'cart' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
                }\`}
              >
                <ShoppingCart className="w-4 h-4" />
                <span>Keranjang</span>
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">
                    {cartCount}
                  </span>
                )}
              </button>

              {user ? (
                <div className="flex items-center space-x-2">
                  <div className="flex items-center space-x-2 px-4 py-2 bg-gray-100 rounded-lg">
                    <User className="w-4 h-4 text-gray-600" />
                    <span className="text-sm text-gray-700">{user.name}</span>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex items-center space-x-1 px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Logout</span>
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setCurrentPage('auth')}
                  className="flex items-center space-x-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Login</span>
                </button>
              )}
            </nav>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {currentPage === 'products' && (
          <div>
            <h2 className="text-3xl font-bold text-gray-800 mb-6">Daftar Produk</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {products.map(product => (
                <div key={product.id} className="bg-white rounded-xl shadow-md overflow-hidden hover:shadow-xl transition">
                  <img src={product.image} alt={product.name} className="w-full h-48 object-cover" />
                  <div className="p-5">
                    <h3 className="text-xl font-semibold text-gray-800 mb-2">{product.name}</h3>
                    <p className="text-gray-600 text-sm mb-3">{product.description}</p>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-2xl font-bold text-blue-600">{formatPrice(product.price)}</span>
                      <span className="text-sm text-gray-500">Stok: {product.stock}</span>
                    </div>
                    <button
                      onClick={() => addToCart(product)}
                      disabled={product.stock === 0}
                      className="w-full bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      <span>{product.stock === 0 ? 'Stok Habis' : 'Tambah ke Keranjang'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {currentPage === 'cart' && (
          <div>
            <h2 className="text-3xl font-bold text-gray-800 mb-6">Keranjang Belanja</h2>
            {cart.length === 0 ? (
              <div className="bg-white rounded-xl shadow-md p-12 text-center">
                <ShoppingCart className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <p className="text-xl text-gray-500 mb-4">Keranjang Anda masih kosong</p>
                <button onClick={() => setCurrentPage('products')} className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition">
                  Mulai Belanja
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-4">
                  {cart.map(item => (
                    <div key={item.id} className="bg-white rounded-xl shadow-md p-5 flex items-center space-x-4">
                      <img src={item.image} alt={item.name} className="w-24 h-24 object-cover rounded-lg" />
                      <div className="flex-1">
                        <h3 className="text-lg font-semibold text-gray-800">{item.name}</h3>
                        <p className="text-blue-600 font-bold">{formatPrice(item.price)}</p>
                        <p className="text-sm text-gray-500">Subtotal: {formatPrice(item.price * item.quantity)}</p>
                      </div>
                      <div className="flex items-center space-x-2">
                        <button onClick={() => updateQuantity(item.id, -1)} className="bg-gray-200 p-2 rounded-lg hover:bg-gray-300 transition">
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-12 text-center font-semibold">{item.quantity}</span>
                        <button onClick={() => updateQuantity(item.id, 1)} className="bg-gray-200 p-2 rounded-lg hover:bg-gray-300 transition">
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                      <button onClick={() => removeFromCart(item.id)} className="text-red-600 hover:bg-red-50 p-2 rounded-lg transition">
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="lg:col-span-1">
                  <div className="bg-white rounded-xl shadow-md p-6 sticky top-24">
                    <h3 className="text-xl font-bold text-gray-800 mb-4">Ringkasan Belanja</h3>
                    <div className="space-y-3 mb-6">
                      <div className="flex justify-between text-gray-600">
                        <span>Total Item</span>
                        <span>{cartCount} item</span>
                      </div>
                      <div className="border-t pt-3 flex justify-between text-xl font-bold text-gray-800">
                        <span>Total</span>
                        <span className="text-blue-600">{formatPrice(cartTotal)}</span>
                      </div>
                    </div>
                    <button onClick={checkout} className="w-full bg-green-600 text-white py-3 px-4 rounded-lg hover:bg-green-700 transition flex items-center justify-center space-x-2">
                      <Check className="w-5 h-5" />
                      <span>Checkout Sekarang</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {currentPage === 'auth' && (
          <div className="max-w-md mx-auto">
            <div className="bg-white rounded-xl shadow-md p-8">
              <h2 className="text-2xl font-bold text-gray-800 mb-6 text-center">
                {isLogin ? 'Login' : 'Register'}
              </h2>
              <form onSubmit={handleAuth} className="space-y-4">
                {!isLogin && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Nama</label>
                    <input
                      type="text"
                      value={authForm.name}
                      onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      required={!isLogin}
                    />
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={authForm.email}
                    onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
                  <input
                    type="password"
                    value={authForm.password}
                    onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    required
                  />
                </div>
                <button type="submit" className="w-full bg-blue-600 text-white py-3 px-4 rounded-lg hover:bg-blue-700 transition font-semibold">
                  {isLogin ? 'Login' : 'Register'}
                </button>
              </form>
              <div className="mt-4 text-center">
                <button onClick={() => setIsLogin(!isLogin)} className="text-blue-600 hover:underline text-sm">
                  {isLogin ? 'Belum punya akun? Register' : 'Sudah punya akun? Login'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="bg-gray-800 text-white mt-16 py-8">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <p>&copy; 2025 Mini E-Commerce. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
};

export default App;`;

  fs.writeFileSync('src/App.js', appJs);
  console.log('✅ Frontend App.js created');
  
  process.chdir('..');
  
  console.log('\n✅ Frontend setup complete!');
  
} catch (error) {
  console.error('❌ Error setting up frontend:', error.message);
  console.log('\n⚠️  You can setup frontend manually with:');
  console.log('   npx create-react-app mini-ecommerce-frontend');
  console.log('   cd mini-ecommerce-frontend');
  console.log('   npm install lucide-react');
}

console.log('\n\n🎉 ========================================');
console.log('🎉  PROJECT SETUP COMPLETED!');
console.log('🎉 ========================================\n');

console.log('📂 Project Structure:');
console.log('   mini-ecommerce-backend/');
console.log('   mini-ecommerce-frontend/\n');

console.log('📝 Next Steps:\n');
console.log('1. Import database:');
console.log('   - Buka phpMyAdmin (http://localhost/phpmyadmin)');
console.log('   - Import file: mini-ecommerce-backend/database.sql\n');

console.log('2. Install backend dependencies:');
console.log('   cd mini-ecommerce-backend');
console.log('   npm install\n');

console.log('3. Run backend:');
console.log('   npm run dev');
console.log('   (Server akan jalan di http://localhost:5000)\n');

console.log('4. Run frontend (terminal baru):');
console.log('   cd mini-ecommerce-frontend');
console.log('   npm start');
console.log('   (React akan jalan di http://localhost:3000)\n');

console.log('✅ Happy Coding! 🚀\n');