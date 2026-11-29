// YouStaCart catalogue: 3-level category tree, vendors, brands and products.
// Everything is static so the whole storefront can be pre-rendered on Vercel.

export type Leaf = { slug: string; name: string; emoji: string };
export type Sub = { slug: string; name: string; children: Leaf[] };
export type Category = {
  slug: string;
  name: string;
  emoji: string;
  hue: number; // used for illustrated product tiles
  children: Sub[];
};

export type Vendor = {
  slug: string;
  name: string;
  emoji: string;
  tagline: string;
  city: string;
  since: number;
  rating: number;
  reviews: number;
  color: string;
  verified: boolean;
};

export type Brand = { slug: string; name: string; emoji: string };

export type Product = {
  id: number;
  slug: string;
  name: string;
  emoji: string;
  hue: number;
  price: number;
  mrp: number;
  discount: number; // percent
  rating: number;
  reviews: number;
  stock: number;
  sold: number;
  brand: string; // brand slug
  vendor: string; // vendor slug
  cat: string;
  sub: string;
  leaf: string;
  colors: string[];
  sizes: string[];
  tags: ("featured" | "flash" | "new" | "best" | "top" | "clearance" | "deal")[];
  description: string;
  highlights: string[];
  specs: [string, string][];
};

const s = (name: string) =>
  name
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

// [leafName, emoji, [productName, price, mrp][]]
type LeafDef = [string, string, [string, number, number][]];
type SubDef = [string, LeafDef[]];
type CatDef = { name: string; emoji: string; hue: number; vendors: string[]; brands: string[]; sizes?: string[]; subs: SubDef[] };

const CLOTH = ["S", "M", "L", "XL", "XXL"];
const SHOE = ["6", "7", "8", "9", "10"];
const KIDS = ["2-3Y", "4-5Y", "6-7Y", "8-9Y"];

const defs: CatDef[] = [
  {
    name: "Men's Fashion",
    emoji: "👔",
    hue: 152,
    vendors: ["urban-threads", "stylehub"],
    brands: ["urbanedge", "denimco", "stridex"],
    subs: [
      ["Clothing", [
        ["T-Shirts", "👕", [["Classic Cotton Crew Neck T-Shirt", 399, 799], ["Oversized Graphic Print Tee", 549, 999], ["Slim Fit Polo T-Shirt", 649, 1299]]],
        ["Shirts", "👔", [["Formal White Oxford Shirt", 899, 1599], ["Checked Casual Flannel Shirt", 749, 1399], ["Linen Mandarin Collar Shirt", 1099, 1999]]],
        ["Jeans", "👖", [["Slim Fit Stretch Denim Jeans", 1199, 2199], ["Relaxed Straight Fit Jeans", 1049, 1899], ["Distressed Tapered Jeans", 1299, 2499]]],
      ]],
      ["Footwear", [
        ["Sneakers", "👟", [["Air Cushion Running Sneakers", 1799, 3499], ["White Leather Low-Top Sneakers", 1499, 2999], ["Knit Breathable Sports Shoes", 1299, 2499]]],
        ["Formal Shoes", "👞", [["Genuine Leather Oxford Shoes", 2299, 3999], ["Classic Derby Formal Shoes", 1999, 3499], ["Tan Brogue Lace-Up Shoes", 2499, 4499]]],
        ["Sandals & Slippers", "🩴", [["Cushioned Flip Flops", 299, 599], ["Outdoor Strap Sandals", 699, 1299], ["Memory Foam Sliders", 499, 999]]],
      ]],
      ["Accessories", [
        ["Watches", "⌚", [["Chronograph Steel Watch", 2499, 4999], ["Minimal Leather Strap Watch", 1499, 2999], ["Smart Fitness Watch Pro", 2999, 5999]]],
        ["Bags & Wallets", "💼", [["Genuine Leather Bi-Fold Wallet", 599, 1199], ["Laptop Backpack 30L", 1299, 2499], ["Executive Office Messenger Bag", 1899, 3499]]],
        ["Sunglasses", "🕶️", [["Polarized Aviator Sunglasses", 799, 1999], ["Classic Wayfarer Sunglasses", 699, 1499], ["Sports Wrap UV400 Sunglasses", 899, 1799]]],
      ]],
    ],
  },
  {
    name: "Women's Fashion",
    emoji: "👗",
    hue: 330,
    vendors: ["stylehub", "urban-threads"],
    brands: ["aurelia", "silkroute", "urbanedge"],
    subs: [
      ["Ethnic Wear", [
        ["Sarees", "🥻", [["Banarasi Silk Saree with Blouse", 2499, 4999], ["Printed Georgette Saree", 999, 1999], ["Cotton Handloom Saree", 1399, 2599]]],
        ["Kurtis", "👚", [["Anarkali Printed Kurti", 799, 1599], ["Straight Cotton Kurti Set", 999, 1899], ["Embroidered A-Line Kurti", 1199, 2199]]],
        ["Lehengas", "👘", [["Bridal Embroidered Lehenga", 6999, 12999], ["Festive Mirror Work Lehenga", 3499, 6499], ["Sequin Party Lehenga Choli", 2999, 5499]]],
      ]],
      ["Western Wear", [
        ["Dresses", "👗", [["Floral Midi Wrap Dress", 1199, 2299], ["Bodycon Party Dress", 999, 1999], ["Tiered Maxi Summer Dress", 1399, 2599]]],
        ["Tops", "🎽", [["Ruffle Sleeve Crop Top", 499, 999], ["Satin Button-Down Top", 699, 1299], ["Ribbed Knit Fitted Top", 549, 1099]]],
        ["Women's Jeans", "👖", [["High Rise Skinny Jeans", 1099, 1999], ["Wide Leg Mom Jeans", 1199, 2199], ["Bootcut Stretch Jeans", 1149, 2099]]],
      ]],
      ["Bags & Jewellery", [
        ["Handbags", "👜", [["Structured Leather Tote Bag", 1599, 3199], ["Quilted Chain Sling Bag", 999, 1999], ["Everyday Shoulder Hobo Bag", 1299, 2499]]],
        ["Necklaces", "📿", [["Kundan Choker Necklace Set", 1499, 2999], ["Gold Plated Layered Chain", 699, 1399], ["Pearl Strand Necklace", 899, 1799]]],
        ["Earrings & Rings", "💍", [["Zircon Studded Cocktail Ring", 499, 999], ["Oxidised Jhumka Earrings", 349, 699], ["Rose Gold Hoop Earrings", 599, 1199]]],
      ]],
    ],
  },
  {
    name: "Electronics",
    emoji: "📱",
    hue: 210,
    vendors: ["technova", "gadget-galaxy"],
    brands: ["voltix", "nexon", "sonora"],
    subs: [
      ["Mobiles & Tablets", [
        ["Smartphones", "📱", [["Nexon X12 Pro 5G (8GB/256GB)", 24999, 32999], ["Voltix Edge 5G (6GB/128GB)", 15999, 19999], ["Nexon Fold Ultra 5G", 89999, 109999]]],
        ["Tablets", "📲", [["Nexon Tab 11 Wi-Fi", 18999, 24999], ["Voltix Pad Kids Edition", 8999, 12999], ["Nexon Tab Pro 12.4 with Stylus", 42999, 52999]]],
        ["Mobile Accessories", "🔌", [["65W GaN Fast Charger", 1299, 2499], ["20000mAh Power Bank", 1499, 2999], ["MagSafe Wireless Charging Pad", 999, 1999]]],
      ]],
      ["Computers", [
        ["Laptops", "💻", [["Voltix Book 14 (i5, 16GB, 512GB SSD)", 54999, 69999], ["Nexon Gaming Laptop RTX 4060", 94999, 119999], ["Voltix Air 13 Ultra-Thin", 64999, 79999]]],
        ["Monitors", "🖥️", [["27\" QHD IPS Monitor 165Hz", 18999, 25999], ["24\" Full HD Eye-Care Monitor", 8999, 12999], ["34\" Ultrawide Curved Monitor", 32999, 42999]]],
        ["Keyboards & Mice", "⌨️", [["Mechanical RGB Gaming Keyboard", 2999, 4999], ["Wireless Silent Mouse", 699, 1299], ["Ergonomic Keyboard & Mouse Combo", 1999, 3499]]],
      ]],
      ["Audio", [
        ["Headphones", "🎧", [["Sonora ANC Over-Ear Headphones", 6999, 12999], ["Wired Studio Monitor Headphones", 3499, 5999], ["Kids Volume-Limited Headphones", 1299, 2299]]],
        ["Speakers", "🔊", [["Sonora Boom Portable Speaker", 2999, 5499], ["Smart Home Speaker with Voice", 3999, 6999], ["2.1 Soundbar with Subwoofer", 8999, 14999]]],
        ["Earbuds", "🎵", [["Sonora Pods Pro TWS Earbuds", 2499, 4999], ["Sports Neckband Earphones", 999, 1999], ["Open-Ear Air Conduction Buds", 3499, 5999]]],
      ]],
    ],
  },
  {
    name: "Home & Kitchen",
    emoji: "🏠",
    hue: 28,
    vendors: ["homenest", "gadget-galaxy"],
    brands: ["kitchenpro", "nestly", "voltix"],
    subs: [
      ["Kitchen Appliances", [
        ["Mixer Grinders", "🥤", [["750W Mixer Grinder 3 Jars", 2999, 4999], ["Nutri Blender 600W", 1999, 3499], ["Juicer Mixer Grinder 1000W", 4499, 6999]]],
        ["Air Fryers", "🍟", [["Digital Air Fryer 4.5L", 4999, 8999], ["Air Fryer Oven 12L", 7999, 12999], ["Compact Air Fryer 2L", 2999, 4999]]],
        ["Kettles & Toasters", "☕", [["Stainless Steel Electric Kettle 1.5L", 799, 1499], ["2-Slice Pop-Up Toaster", 1299, 2199], ["Sandwich Maker Grill", 1099, 1899]]],
      ]],
      ["Cookware & Dining", [
        ["Pressure Cookers", "🍲", [["Aluminium Pressure Cooker 5L", 1499, 2499], ["Stainless Steel Cooker 3L", 1899, 2999], ["Induction Base Cooker Combo", 2999, 4999]]],
        ["Pans & Tawas", "🍳", [["Non-Stick Fry Pan 24cm", 699, 1299], ["Cast Iron Dosa Tawa", 999, 1699], ["Granite Kadai with Lid", 1299, 2299]]],
        ["Dinner Sets", "🍽️", [["Melamine Dinner Set 32 Pcs", 2499, 4499], ["Opalware Dinner Set 19 Pcs", 1999, 3499], ["Ceramic Handpainted Set 18 Pcs", 3499, 5999]]],
      ]],
      ["Home Decor", [
        ["Wall Clocks", "🕰️", [["Vintage Roman Wall Clock", 899, 1699], ["Silent Sweep Modern Clock", 699, 1299], ["Wooden Pendulum Clock", 2499, 3999]]],
        ["Lamps & Lighting", "💡", [["Smart LED Table Lamp", 1299, 2499], ["Rattan Floor Lamp", 2999, 4999], ["Warm Fairy String Lights", 399, 799]]],
        ["Plants & Planters", "🪴", [["Ceramic Planter Set of 3", 899, 1599], ["Artificial Money Plant", 549, 999], ["Hanging Macrame Planter", 449, 899]]],
      ]],
    ],
  },
  {
    name: "Beauty & Health",
    emoji: "💄",
    hue: 345,
    vendors: ["glowup-beauty", "stylehub"],
    brands: ["glowra", "purelle", "aurelia"],
    subs: [
      ["Makeup", [
        ["Lipsticks", "💄", [["Matte Liquid Lipstick", 399, 699], ["Creamy Satin Lipstick", 349, 599], ["Lip Crayon Set of 4", 699, 1199]]],
        ["Foundation & Concealer", "🧴", [["Full Coverage Foundation 30ml", 649, 999], ["Brightening Concealer Stick", 449, 799], ["BB Cushion Compact SPF 30", 799, 1299]]],
        ["Nail Care", "💅", [["Gel Finish Nail Polish Set", 499, 899], ["Quick Dry Nail Paint", 199, 349], ["Manicure Kit 12-in-1", 599, 1099]]],
      ]],
      ["Skincare", [
        ["Face Wash", "🫧", [["Vitamin C Brightening Face Wash", 299, 499], ["Salicylic Acid Acne Face Wash", 349, 599], ["Gentle Hydrating Cleanser", 399, 699]]],
        ["Moisturisers & Serums", "🧪", [["Niacinamide 10% Serum", 499, 899], ["Hyaluronic Acid Moisturiser", 549, 899], ["Retinol Night Cream", 699, 1199]]],
        ["Sunscreen", "☀️", [["SPF 50 Matte Sunscreen Gel", 399, 649], ["Tinted Sunscreen SPF 40", 499, 799], ["Kids Mineral Sunscreen", 449, 749]]],
      ]],
      ["Personal Care", [
        ["Hair Dryers & Stylers", "💨", [["Ionic Hair Dryer 1800W", 1499, 2999], ["Ceramic Hair Straightener", 1199, 2299], ["Auto Rotating Hair Curler", 1699, 2999]]],
        ["Trimmers & Shavers", "🪒", [["Cordless Beard Trimmer", 1299, 2199], ["Body Groomer Waterproof", 1599, 2799], ["Rotary Electric Shaver", 2499, 3999]]],
        ["Perfumes", "🌸", [["Oud Intense Eau de Parfum 100ml", 1499, 2999], ["Floral Bloom EDP for Women", 1299, 2499], ["Fresh Aqua Deo Body Mist", 349, 599]]],
      ]],
    ],
  },
  {
    name: "Grocery",
    emoji: "🛒",
    hue: 95,
    vendors: ["freshbasket"],
    brands: ["farmfresh", "nutrigold"],
    subs: [
      ["Staples", [
        ["Rice", "🍚", [["Premium Basmati Rice 5kg", 649, 899], ["Sona Masoori Rice 10kg", 799, 999], ["Organic Brown Rice 1kg", 199, 299]]],
        ["Atta & Flours", "🌾", [["Whole Wheat Chakki Atta 10kg", 449, 599], ["Multigrain Atta 5kg", 349, 449], ["Besan Gram Flour 1kg", 119, 160]]],
        ["Dals & Pulses", "🫘", [["Toor Dal Unpolished 1kg", 179, 220], ["Moong Dal Yellow 1kg", 159, 199], ["Rajma Chitra 1kg", 189, 240]]],
      ]],
      ["Snacks & Beverages", [
        ["Tea & Coffee", "🍵", [["Assam CTC Tea 1kg", 449, 599], ["Filter Coffee Powder 500g", 349, 449], ["Green Tea 100 Bags", 399, 549]]],
        ["Biscuits & Cookies", "🍪", [["Butter Cookies Tin 400g", 249, 349], ["Digestive Biscuits Family Pack", 149, 199], ["Choco Chip Cookies 300g", 179, 240]]],
        ["Juices & Drinks", "🧃", [["Mixed Fruit Juice 1L Pack of 3", 299, 399], ["Cold Pressed Orange Juice", 149, 199], ["Coconut Water 200ml x 6", 349, 449]]],
      ]],
      ["Dry Fruits & Nuts", [
        ["Almonds", "🌰", [["California Almonds 500g", 449, 699], ["Roasted Salted Almonds 250g", 299, 399], ["Mamra Almonds 250g", 599, 799]]],
        ["Cashews", "🥜", [["Whole Cashews W320 500g", 549, 799], ["Masala Cashews 200g", 249, 349], ["Cashew Splits 1kg", 799, 1099]]],
        ["Dates & Raisins", "🍇", [["Medjool Dates 500g", 699, 999], ["Kishmish Green Raisins 500g", 249, 349], ["Seedless Black Raisins 250g", 179, 249]]],
      ]],
    ],
  },
  {
    name: "Kids & Toys",
    emoji: "🧸",
    hue: 45,
    vendors: ["littlejoy-kids"],
    brands: ["tinytots", "playbox"],
    subs: [
      ["Toys & Games", [
        ["Soft Toys", "🧸", [["Giant Teddy Bear 3ft", 1299, 2499], ["Unicorn Plush Toy", 599, 999], ["Bunny Soft Toy Set", 499, 899]]],
        ["Building Blocks", "🧱", [["Creative Blocks 500 Pcs", 999, 1799], ["Magnetic Tiles 64 Pcs", 1899, 3299], ["City Builder Construction Set", 1499, 2499]]],
        ["Remote Control Toys", "🚗", [["4WD Rock Crawler RC Car", 1999, 3499], ["Mini Drone with Camera", 2999, 4999], ["Stunt RC Car 360°", 1299, 2299]]],
      ]],
      ["Kids Clothing", [
        ["Boys Wear", "🩳", [["Boys Cotton T-Shirt Pack of 3", 699, 1299], ["Boys Denim Jacket", 999, 1799], ["Boys Cargo Shorts", 499, 899]]],
        ["Girls Wear", "👒", [["Girls Floral Frock", 799, 1499], ["Girls Leggings Pack of 2", 449, 799], ["Girls Party Gown", 1299, 2499]]],
        ["Baby Rompers", "👶", [["Organic Cotton Romper Set", 599, 999], ["Baby Sleepsuit Pack of 3", 899, 1599], ["Hooded Winter Romper", 799, 1399]]],
      ]],
      ["Baby Care", [
        ["Feeding", "🍼", [["Anti-Colic Feeding Bottle 250ml", 349, 599], ["Silicone Feeding Set", 599, 999], ["Sipper Cup Spill Proof", 299, 499]]],
        ["Bath & Skin", "🛁", [["Baby Bath Tub with Seat", 899, 1499], ["Tear-Free Baby Shampoo", 249, 399], ["Baby Massage Oil 200ml", 199, 299]]],
        ["Diapers & Wipes", "🧷", [["Pant Diapers Medium 72 Pcs", 899, 1299], ["Water Wipes Pack of 4", 499, 699], ["Cloth Diaper Reusable Set", 1199, 1899]]],
      ]],
    ],
  },
  {
    name: "Sports & Fitness",
    emoji: "🏏",
    hue: 190,
    vendors: ["sportzone"],
    brands: ["stridex", "ironfit"],
    subs: [
      ["Cricket", [
        ["Cricket Bats", "🏏", [["English Willow Cricket Bat", 4999, 7999], ["Kashmir Willow Bat Full Size", 1499, 2499], ["Tennis Ball Cricket Bat", 799, 1299]]],
        ["Cricket Balls", "🥎", [["Leather Cricket Ball Red", 499, 799], ["Tennis Balls Pack of 6", 349, 599], ["Synthetic Practice Balls x3", 299, 499]]],
        ["Cricket Kits", "🎒", [["Complete Cricket Kit Senior", 6999, 9999], ["Batting Pads & Gloves Combo", 1999, 2999], ["Cricket Kit Bag with Wheels", 1799, 2799]]],
      ]],
      ["Fitness Equipment", [
        ["Dumbbells", "🏋️", [["Adjustable Dumbbells 20kg Set", 2999, 4999], ["Neoprene Dumbbells 2x3kg", 899, 1499], ["Hex Rubber Dumbbells 2x5kg", 1499, 2299]]],
        ["Yoga Mats", "🧘", [["Anti-Slip Yoga Mat 6mm", 599, 1199], ["TPE Eco Yoga Mat 8mm", 999, 1799], ["Yoga Block & Strap Kit", 499, 899]]],
        ["Resistance Bands", "💪", [["Resistance Band Set of 5", 499, 999], ["Pull-Up Assist Bands", 799, 1399], ["Fabric Hip Booty Bands x3", 399, 799]]],
      ]],
      ["Cycling", [
        ["Bicycles", "🚲", [["26T Mountain Bike 21 Speed", 11999, 16999], ["City Commuter Cycle", 7499, 9999], ["Kids Bicycle 16T with Trainer", 4999, 6999]]],
        ["Cycling Helmets", "⛑️", [["Aero Road Cycling Helmet", 1499, 2499], ["Kids Adjustable Helmet", 799, 1299], ["MTB Helmet with Visor", 1999, 2999]]],
        ["Cycle Accessories", "🔦", [["Rechargeable Bike Light Set", 699, 1199], ["Bike Bottle Holder & Bottle", 349, 599], ["Digital Cycle Computer", 999, 1699]]],
      ]],
    ],
  },
];

export const vendors: Vendor[] = [
  { slug: "urban-threads", name: "Urban Threads", emoji: "🧵", tagline: "Everyday menswear, made right", city: "Delhi", since: 2019, rating: 4.6, reviews: 1820, color: "#0B3B43", verified: true },
  { slug: "stylehub", name: "StyleHub", emoji: "✨", tagline: "Trend-first fashion for every occasion", city: "Mumbai", since: 2018, rating: 4.7, reviews: 2640, color: "#B4235A", verified: true },
  { slug: "technova", name: "TechNova Store", emoji: "⚡", tagline: "Genuine gadgets with GST invoice", city: "Bengaluru", since: 2017, rating: 4.8, reviews: 5310, color: "#1D4ED8", verified: true },
  { slug: "gadget-galaxy", name: "Gadget Galaxy", emoji: "🪐", tagline: "Smart tech for smart homes", city: "Hyderabad", since: 2020, rating: 4.4, reviews: 960, color: "#6D28D9", verified: true },
  { slug: "homenest", name: "HomeNest", emoji: "🏡", tagline: "Kitchen & décor that feels like home", city: "Jaipur", since: 2016, rating: 4.6, reviews: 3120, color: "#C2410C", verified: true },
  { slug: "glowup-beauty", name: "GlowUp Beauty", emoji: "🌷", tagline: "100% authentic beauty & care", city: "Pune", since: 2021, rating: 4.5, reviews: 1410, color: "#DB2777", verified: true },
  { slug: "freshbasket", name: "FreshBasket", emoji: "🥬", tagline: "Pantry essentials at your doorstep", city: "Noida", since: 2022, rating: 4.3, reviews: 780, color: "#2FAF40", verified: false },
  { slug: "littlejoy-kids", name: "LittleJoy Kids", emoji: "🎈", tagline: "Safe, joyful picks for little ones", city: "Chennai", since: 2019, rating: 4.7, reviews: 1290, color: "#D97706", verified: true },
  { slug: "sportzone", name: "SportZone", emoji: "🏆", tagline: "Gear up. Play harder.", city: "Kolkata", since: 2018, rating: 4.5, reviews: 1670, color: "#0E7490", verified: true },
];

export const brands: Brand[] = [
  { slug: "urbanedge", name: "UrbanEdge", emoji: "🔷" },
  { slug: "denimco", name: "DenimCo", emoji: "🧢" },
  { slug: "stridex", name: "Stridex", emoji: "⚡" },
  { slug: "aurelia", name: "Aurelia", emoji: "👑" },
  { slug: "silkroute", name: "SilkRoute", emoji: "🪡" },
  { slug: "voltix", name: "Voltix", emoji: "🔋" },
  { slug: "nexon", name: "Nexon", emoji: "📡" },
  { slug: "sonora", name: "Sonora", emoji: "🎶" },
  { slug: "kitchenpro", name: "KitchenPro", emoji: "🔪" },
  { slug: "nestly", name: "Nestly", emoji: "🪺" },
  { slug: "glowra", name: "Glowra", emoji: "🌟" },
  { slug: "purelle", name: "Purelle", emoji: "💧" },
  { slug: "farmfresh", name: "FarmFresh", emoji: "🌱" },
  { slug: "nutrigold", name: "NutriGold", emoji: "🥇" },
  { slug: "tinytots", name: "TinyTots", emoji: "🐣" },
  { slug: "playbox", name: "PlayBox", emoji: "🎲" },
  { slug: "ironfit", name: "IronFit", emoji: "🏋️" },
];

// deterministic pseudo random so builds are stable
const rnd = (n: number) => {
  const x = Math.sin(n * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};

const COLORS: Record<string, string[]> = {
  "mens-fashion": ["Black", "Navy", "Olive", "White"],
  "womens-fashion": ["Rose", "Maroon", "Ivory", "Teal"],
  electronics: ["Graphite", "Silver", "Ocean Blue"],
  "home-and-kitchen": ["Steel", "Black", "Red"],
  "sports-and-fitness": ["Black", "Blue", "Orange"],
  "kids-and-toys": ["Yellow", "Sky Blue", "Pink"],
};

export const categories: Category[] = [];
export const products: Product[] = [];

let id = 1;
for (const c of defs) {
  const cat: Category = { slug: s(c.name), name: c.name, emoji: c.emoji, hue: c.hue, children: [] };
  categories.push(cat);
  c.subs.forEach(([subName, leaves], si) => {
    const sub: Sub = { slug: s(subName), name: subName, children: [] };
    cat.children.push(sub);
    leaves.forEach(([leafName, emoji, items], li) => {
      const leaf: Leaf = { slug: s(leafName), name: leafName, emoji };
      sub.children.push(leaf);
      items.forEach(([name, price, mrp], pi) => {
        const r = rnd(id);
        const r2 = rnd(id * 7);
        const discount = Math.round(((mrp - price) / mrp) * 100);
        const brand = c.brands[(si + li + pi) % c.brands.length];
        const vendor = c.vendors[(li + pi) % c.vendors.length];
        const isFashion = cat.slug.includes("fashion");
        let sizes: string[] = [];
        if (isFashion && /shoe|sneaker|sandal|slipper/i.test(leafName)) sizes = SHOE;
        else if (isFashion && sub.name.match(/Clothing|Ethnic|Western/)) sizes = CLOTH;
        else if (cat.slug === "kids-and-toys" && sub.name === "Kids Clothing") sizes = KIDS;
        const tags: Product["tags"] = [];
        if (pi === 0 && li === 0) tags.push("featured");
        if (r > 0.82) tags.push("flash");
        if (pi === 2) tags.push("new");
        if (r2 > 0.7) tags.push("best");
        if (r < 0.25) tags.push("top");
        if (discount >= 45) tags.push("clearance");
        if (r2 < 0.12) tags.push("deal");
        const bName = brands.find((b) => b.slug === brand)!.name;
        products.push({
          id,
          slug: `${s(name)}-${id}`,
          name,
          emoji,
          hue: c.hue,
          price,
          mrp,
          discount,
          rating: Math.round((3.6 + r * 1.4) * 10) / 10,
          reviews: Math.floor(12 + r2 * 480),
          stock: r < 0.06 && !(pi === 0 && li === 0) ? 0 : Math.floor(5 + r2 * 120),
          sold: Math.floor(40 + r * 2400),
          brand,
          vendor,
          cat: cat.slug,
          sub: sub.slug,
          leaf: leaf.slug,
          colors: COLORS[cat.slug] ?? [],
          sizes,
          tags,
          description: `The ${name} by ${bName} is one of our most-loved picks in ${leafName}. Thoughtfully designed for everyday use, it combines dependable quality with great value — sold and shipped by a verified YouStaCart seller with easy 7-day returns.`,
          highlights: [
            `Genuine ${bName} product with brand warranty`,
            `Top-rated in ${leafName}`,
            "Free delivery on orders above ₹499",
            "7-day easy return & replacement",
            "Cash on Delivery available",
          ],
          specs: [
            ["Brand", bName],
            ["Category", `${cat.name} › ${sub.name} › ${leafName}`],
            ["Model No.", `YSC-${String(id).padStart(5, "0")}`],
            ["Country of Origin", "India"],
            ["Warranty", cat.slug === "electronics" || cat.slug === "home-and-kitchen" ? "1 Year Manufacturer Warranty" : "Not applicable"],
            ["In the Box", `1 x ${name}`],
          ],
        });
        id++;
      });
    });
  });
}

// ---------- helpers ----------
export const getCategory = (slug: string) => categories.find((c) => c.slug === slug);
export const getProduct = (slug: string) => products.find((p) => p.slug === slug);
export const getVendor = (slug: string) => vendors.find((v) => v.slug === slug);
export const getBrand = (slug: string) => brands.find((b) => b.slug === slug);
export const byTag = (t: Product["tags"][number]) => products.filter((p) => p.tags.includes(t));

export function resolveCategoryPath(path: string[]) {
  const [c, sb, lf] = path;
  const cat = getCategory(c);
  if (!cat) return null;
  const sub = sb ? cat.children.find((x) => x.slug === sb) : undefined;
  if (sb && !sub) return null;
  const leaf = lf && sub ? sub.children.find((x) => x.slug === lf) : undefined;
  if (lf && !leaf) return null;
  if (path.length > 3) return null;
  const list = products.filter(
    (p) => p.cat === cat.slug && (!sub || p.sub === sub.slug) && (!leaf || p.leaf === leaf.slug),
  );
  return { cat, sub, leaf, products: list };
}

export function allCategoryPaths() {
  const out: string[][] = [];
  for (const c of categories) {
    out.push([c.slug]);
    for (const sb of c.children) {
      out.push([c.slug, sb.slug]);
      for (const l of sb.children) out.push([c.slug, sb.slug, l.slug]);
    }
  }
  return out;
}

export const productUrl = (p: Product) => `/product/${p.slug}`;
export const leafUrl = (p: Product) => `/category/${p.cat}/${p.sub}/${p.leaf}`;
export const leafName = (p: Product) =>
  getCategory(p.cat)!.children.find((x) => x.slug === p.sub)!.children.find((x) => x.slug === p.leaf)!.name;

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");

export const SITE = {
  name: "YouStaCart",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://youstacart.vercel.app",
  phone: "+91 98765 43210",
  email: "support@youstacart.com",
  address: "Sector 62, Noida, Uttar Pradesh 201301, India",
  tagline: "India's trusted multi-vendor marketplace",
};
