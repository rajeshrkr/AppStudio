'use strict';
/**
 * In-memory mock of the QuickBite food order procedures (same rules, columns and messages as sql/FoodOrder.sql).
 * Used to run the demo without SQL Server. Returns the shape of the Studio SQL test runner:
 * { durationMs, resultSets: [{ rowCount, columns, rows }] }.
 * Changes ARE kept in memory (unlike the real test runner, which rolls back), so the whole order flow can be
 * walked through in Preview. reset() restores the sample data. setClock(fn) replaces the clock (tests).
 */
const SETTINGS = { DemoStageSeconds: 20, DeliveryFee: 30, TaxPercent: 5, OtpMinutes: 5, ImageBaseUrl: '' };
const fs = require('fs');
const path = require('path');

/** Pictures (sql/FoodOrder_Images.sql = images/*.jpg): ImageBaseUrl + key + '.jpg', or a data URL of the stored picture. */
const COVER_KEYS = ['spice-route-biryani', 'dosa-corner', 'pizza-piazza', 'green-bowl', 'sugar-and-spoon', 'wok-this-way'];
const ITEM_KEYS = ['chicken-biryani', 'mutton-biryani', 'veg-biryani', 'chicken-65', 'bread-halwa', 'masala-dosa', 'ghee-roast', 'idli-vada', 'mini-meals', 'filter-coffee', 'margherita', 'farmhouse', 'pepper-chicken-pizza', 'garlic-bread', 'pasta-alfredo', 'quinoa-bowl', 'chicken-bowl', 'greek-salad', 'cold-pressed-juice', 'chocolate-brownie', 'gulab-jamun', 'coconut-scoop', 'red-velvet', 'hakka-noodles', 'chilli-chicken', 'veg-fried-rice'];
const imageCache = {};
function imageUrl(key) {
  if (!key) return null;
  if (SETTINGS.ImageBaseUrl) return `${SETTINGS.ImageBaseUrl}${key}.jpg`;
  if (!(key in imageCache)) {
    const file = path.join(__dirname, '..', 'images', `${key}.jpg`);
    imageCache[key] = fs.existsSync(file) ? `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}` : null;
  }
  return imageCache[key];
}
const RUPEE = '₹';
const STAR = '★';

let clock = () => new Date();
const now = () => clock();
let state;

const item = (ItemID, RestaurantID, Category, ItemName, Description, Price, IsVeg, IsBestseller = false, IsAvailable = true) => ({
  ItemID,
  RestaurantID,
  Category,
  ItemName,
  Description,
  Price,
  IsVeg,
  IsBestseller,
  IsAvailable,
  SortNo: ItemID,
});

function reset() {
  const yday = new Date(now());
  yday.setDate(yday.getDate() - 1);
  yday.setHours(20, 0, 0, 0);
  state = {
    customers: [{ CustomerID: 1, Mobile: '9876543210', CustomerName: 'Priya', Address: 'Flat 4B, Lotus Apartments, 12 Park Road, Anna Nagar, Chennai 600040' }],
    otps: [],
    restaurants: [
      { RestaurantID: 1, RestaurantName: 'Spice Route Biryani', Cuisine: 'Biryani, Mughlai', Area: 'Anna Nagar', Rating: 4.4, RatingCount: 2140, DeliveryMinutes: 30, CostForTwo: 350, OfferText: '40% OFF up to 80', IsOpen: true, OpensText: null, RouteNo: 1 },
      { RestaurantID: 2, RestaurantName: 'Dosa Corner', Cuisine: 'South Indian', Area: 'T. Nagar', Rating: 4.6, RatingCount: 3810, DeliveryMinutes: 20, CostForTwo: 200, OfferText: 'Free delivery', IsOpen: true, OpensText: null, RouteNo: 2 },
      { RestaurantID: 3, RestaurantName: 'Pizza Piazza', Cuisine: 'Pizzas, Italian', Area: 'Adyar', Rating: 4.2, RatingCount: 1260, DeliveryMinutes: 35, CostForTwo: 500, OfferText: 'Buy 1 Get 1', IsOpen: true, OpensText: null, RouteNo: 3 },
      { RestaurantID: 4, RestaurantName: 'Green Bowl', Cuisine: 'Salads, Healthy', Area: 'Velachery', Rating: 4.3, RatingCount: 640, DeliveryMinutes: 25, CostForTwo: 300, OfferText: null, IsOpen: true, OpensText: null, RouteNo: 4 },
      { RestaurantID: 5, RestaurantName: 'Sugar and Spoon', Cuisine: 'Desserts, Ice Cream', Area: 'Mylapore', Rating: 4.5, RatingCount: 980, DeliveryMinutes: 25, CostForTwo: 250, OfferText: '20% OFF', IsOpen: true, OpensText: null, RouteNo: 2 },
      { RestaurantID: 6, RestaurantName: 'Wok This Way', Cuisine: 'Chinese, Asian', Area: 'Nungambakkam', Rating: 4.1, RatingCount: 720, DeliveryMinutes: 40, CostForTwo: 450, OfferText: null, IsOpen: false, OpensText: 'Opens at 7 PM', RouteNo: 1 },
    ],
    items: [
      item(1, 1, 'Biryani', 'Chicken Dum Biryani', 'Slow-cooked basmati rice with tender chicken, raita and salna', 249, false, true),
      item(2, 1, 'Biryani', 'Mutton Biryani', 'Seeraga samba rice with mutton, served with brinjal curry', 349, false),
      item(3, 1, 'Biryani', 'Veg Biryani', 'Mixed vegetables and paneer with fragrant rice', 199, true),
      item(4, 1, 'Starters', 'Chicken 65', 'Crispy spicy fried chicken', 189, false, true),
      item(5, 1, 'Desserts', 'Bread Halwa', 'Rich bread pudding with ghee and nuts', 89, true),
      item(6, 2, 'Dosa', 'Masala Dosa', 'Crisp dosa with potato masala, chutneys and sambar', 90, true, true),
      item(7, 2, 'Dosa', 'Ghee Roast', 'Paper-thin dosa roasted in ghee', 110, true),
      item(8, 2, 'Idli', 'Idli (2) with Vada', 'Soft idlis and a medu vada with chutneys', 70, true, true),
      item(9, 2, 'Meals', 'Mini Meals', 'Rice, sambar, rasam, 2 poriyal, curd and payasam', 150, true),
      item(10, 2, 'Drinks', 'Filter Coffee', 'Strong South Indian filter coffee', 40, true),
      item(11, 3, 'Pizza', 'Margherita', 'Tomato, mozzarella and basil', 249, true, true),
      item(12, 3, 'Pizza', 'Farmhouse', 'Onion, capsicum, tomato and mushroom', 329, true),
      item(13, 3, 'Pizza', 'Pepper Chicken', 'Pepper chicken, onion and jalapeno', 379, false, true),
      item(14, 3, 'Sides', 'Garlic Bread', 'Toasted with garlic butter and herbs', 129, true),
      item(15, 3, 'Sides', 'Pasta Alfredo', 'Penne in a creamy white sauce', 229, true, false, false),
      item(16, 4, 'Bowls', 'Quinoa Power Bowl', 'Quinoa, chickpeas, greens and lemon dressing', 279, true, true),
      item(17, 4, 'Bowls', 'Grilled Chicken Bowl', 'Herb grilled chicken, brown rice and veggies', 319, false),
      item(18, 4, 'Salads', 'Greek Salad', 'Cucumber, olives, tomato and feta', 229, true),
      item(19, 4, 'Drinks', 'Cold-pressed Juice', 'Orange, carrot and ginger', 149, true),
      item(20, 5, 'Desserts', 'Chocolate Brownie', 'Warm fudgy brownie', 129, true, true),
      item(21, 5, 'Desserts', 'Gulab Jamun (2)', 'Soft dumplings in rose syrup', 79, true),
      item(22, 5, 'Ice Cream', 'Tender Coconut Scoop', 'Natural tender coconut ice cream', 99, true, true),
      item(23, 5, 'Cakes', 'Red Velvet Slice', 'Cream cheese frosting', 149, true),
      item(24, 6, 'Mains', 'Hakka Noodles', 'Wok-tossed noodles with vegetables', 199, true, true),
      item(25, 6, 'Mains', 'Chilli Chicken', 'Spicy Indo-Chinese chicken', 249, false, true),
      item(26, 6, 'Mains', 'Veg Fried Rice', 'Classic fried rice with vegetables', 179, true),
    ],
    cart: [], // { CustomerID, ItemID, Qty, AddedAt }
    orders: [
      {
        OrderID: 1,
        OrderNo: 'QB-10001',
        CustomerID: 1,
        RestaurantID: 2,
        ItemTotal: 250,
        DeliveryFee: 0,
        Taxes: 13,
        ToPay: 263,
        PaymentMode: 'UPI',
        Address: 'Flat 4B, Lotus Apartments, 12 Park Road, Anna Nagar, Chennai 600040',
        Instructions: null,
        RiderName: 'Karthik',
        RiderPhone: '9840011111',
        PlacedAt: yday,
        items: [
          { ItemID: 6, ItemName: 'Masala Dosa', Qty: 2, Price: 90 },
          { ItemID: 8, ItemName: 'Idli (2) with Vada', Qty: 1, Price: 70 },
        ],
      },
    ],
    ratings: [{ OrderID: 1, FoodRating: 5, DeliveryRating: 4, Remarks: 'Hot and crispy.' }],
  };
}
reset();

const pad = (n) => String(n).padStart(2, '0');
const time = (d) => `${pad(d.getHours() % 12 || 12)}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
/** Indian digit grouping (1,23,456), like FORMAT(n, 'N0', 'en-IN'). */
const money = (n) => {
  const s = String(Math.round(Math.abs(n)));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${RUPEE}${n < 0 ? '-' : ''}${rest ? `${rest},` : ''}${last3}`;
};
const msg = (MsgCode, MsgDesc, extra = {}) => [[{ MsgCode, MsgDesc, ...extra }]];
const cleanMobile = (v) => {
  let m = String(v ?? '')
    .trim()
    .replace(/[ -]/g, '');
  if (m.startsWith('+91')) m = m.slice(3);
  return m;
};
const customer = (id) => state.customers.find((c) => c.CustomerID === Number(id));
const restaurant = (id) => state.restaurants.find((r) => r.RestaurantID === Number(id));
const menuItem = (id) => state.items.find((i) => i.ItemID === Number(id));
const cartOf = (customerId) => state.cart.filter((c) => c.CustomerID === Number(customerId));
const elapsed = (o) => Math.floor((now() - o.PlacedAt) / 1000);
const S = () => SETTINGS.DemoStageSeconds;
/** 0 placed, 1 accepted, 2 preparing, 3 on the way, 4 delivered (same as fn_Stage). */
const stageOf = (e, s = S()) => (e >= 5 * s ? 4 : e >= 3 * s ? 3 : e >= 2 * s ? 2 : e >= s ? 1 : 0);
const ratingOf = (orderId) => state.ratings.find((r) => r.OrderID === orderId);
const freeDelivery = (r) => Boolean(r && r.OfferText === 'Free delivery');
const cartTotals = (customerId) => {
  const lines = cartOf(customerId).map((c) => ({ ...c, item: menuItem(c.ItemID) }));
  const count = lines.reduce((a, l) => a + l.Qty, 0);
  const total = lines.reduce((a, l) => a + l.Qty * l.item.Price, 0);
  const rest = lines.length ? restaurant(lines[0].item.RestaurantID) : null;
  return { lines, count, total, rest };
};
const ratingCount = (n) => (n >= 1000 ? `${(Math.floor(n / 100) / 10).toFixed(1)}k` : String(n));

const procedures = {
  MobileCodeSample_FD_Otp_Send_sp({ Mobile }) {
    const m = cleanMobile(Mobile);
    if (!/^[6-9]\d{9}$/.test(m)) return msg(1, 'Enter a valid 10-digit mobile number.', { Mobile: '', DemoOtp: '' });
    const recent = state.otps.filter((o) => o.Mobile === m && o.CreatedAt > now() - 10 * 60000);
    if (recent.length >= 5) return msg(1, 'Too many OTP requests. Try again in 10 minutes.', { Mobile: m, DemoOtp: '' });
    const code = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    state.otps.filter((o) => o.Mobile === m && !o.UsedAt).forEach((o) => (o.UsedAt = now()));
    state.otps.push({ Mobile: m, Code: code, CreatedAt: now(), ExpiresAt: new Date(now().getTime() + SETTINGS.OtpMinutes * 60000), Attempts: 0, UsedAt: null });
    return msg(0, `OTP sent to ${m.slice(0, 2)}XXXXXX${m.slice(-2)}. Demo OTP: ${code}`, { Mobile: m, DemoOtp: code });
  },
  MobileCodeSample_FD_Otp_Verify_sp({ Mobile, Otp }) {
    const m = cleanMobile(Mobile);
    const none = { CustomerID: null, CustomerName: '' };
    const o = state.otps.filter((x) => x.Mobile === m && !x.UsedAt).slice(-1)[0];
    if (!o) return msg(1, 'Request an OTP first.', none);
    if (o.ExpiresAt < now()) return msg(1, 'This OTP has expired. Tap Resend OTP.', none);
    if (o.Attempts >= 3) return msg(1, 'Too many wrong attempts. Tap Resend OTP.', none);
    if (String(Otp ?? '').trim() !== o.Code) {
      o.Attempts += 1;
      return msg(1, `Incorrect OTP. ${2 - (o.Attempts - 1)} attempt(s) left.`, none);
    }
    o.UsedAt = now();
    let c = state.customers.find((x) => x.Mobile === m);
    if (!c) {
      c = { CustomerID: Math.max(...state.customers.map((x) => x.CustomerID)) + 1, Mobile: m, CustomerName: null, Address: null };
      state.customers.push(c);
    }
    return msg(0, `Welcome${c.CustomerName ? `, ${c.CustomerName}` : ''}!`, { CustomerID: c.CustomerID, CustomerName: c.CustomerName || 'Guest' });
  },
  MobileCodeSample_FD_Home_Get_sp({ CustomerID }) {
    const c = customer(CustomerID);
    if (!c) return [[]];
    const active = state.orders
      .filter((o) => o.CustomerID === c.CustomerID && (stageOf(elapsed(o)) < 4 || !ratingOf(o.OrderID)))
      .sort((a, b) => b.PlacedAt - a.PlacedAt)[0];
    let text = '';
    if (active) {
      const st = stageOf(elapsed(active));
      const name = restaurant(active.RestaurantID).RestaurantName;
      text =
        st < 4
          ? `Your order from ${name} is ${['placed', 'accepted', 'being prepared', 'on the way'][st]}. Tap to track.`
          : `Your order from ${name} was delivered. Tap to rate it.`;
    }
    return [
      [
        {
          CustomerID: c.CustomerID,
          Greeting: `Hi ${c.CustomerName || 'there'}`,
          AddressText: c.Address || 'Add your delivery address at checkout',
          ActiveOrderID: active ? active.OrderID : 0,
          ActiveOrderText: text,
          ShowActiveOrder: Boolean(active),
        },
      ],
    ];
  },
  MobileCodeSample_FD_Restaurant_List_sp({ Search }) {
    const q = String(Search ?? '')
      .trim()
      .toLowerCase();
    const hit = (r) =>
      !q ||
      r.RestaurantName.toLowerCase().includes(q) ||
      r.Cuisine.toLowerCase().includes(q) ||
      state.items.some((i) => i.RestaurantID === r.RestaurantID && i.ItemName.toLowerCase().includes(q));
    const rows = state.restaurants
      .filter(hit)
      .sort((a, b) => Number(b.IsOpen) - Number(a.IsOpen) || b.Rating - a.Rating || a.RestaurantName.localeCompare(b.RestaurantName))
      .map((r) => ({
        RestaurantID: r.RestaurantID,
        RestaurantName: r.RestaurantName,
        SubTitle: `${r.Cuisine} - ${r.Area}`,
        InfoText: `${STAR} ${r.Rating.toFixed(1)} (${ratingCount(r.RatingCount)})  ${r.DeliveryMinutes}-${r.DeliveryMinutes + 5} min  ${money(r.CostForTwo)} for two`,
        OfferText: !r.IsOpen ? r.OpensText || 'Closed' : r.OfferText || '',
        ImageUrl: imageUrl(COVER_KEYS[r.RestaurantID - 1]),
      }));
    return [rows];
  },
  MobileCodeSample_FD_Restaurant_Get_sp({ RestaurantID, CustomerID }) {
    const r = restaurant(RestaurantID);
    if (!r) return [[]];
    const { count, total } = cartTotals(CustomerID);
    return [
      [
        {
          RestaurantID: r.RestaurantID,
          RestaurantName: r.RestaurantName,
          Cuisine: r.Cuisine,
          Area: r.Area,
          InfoText: `${STAR} ${r.Rating.toFixed(1)}  -  ${r.DeliveryMinutes}-${r.DeliveryMinutes + 5} min  -  ${money(r.CostForTwo)} for two`,
          OfferText: !r.IsOpen ? `Closed now. ${r.OpensText || ''}` : r.OfferText || 'Tap an item to add it to your cart',
          IsOpen: r.IsOpen,
          CartCount: count,
          CartText: count ? `${count} ${count === 1 ? 'item' : 'items'}  |  ${money(total)}   View cart` : '',
          ShowCartBar: count > 0,
          ImageUrl: imageUrl(COVER_KEYS[r.RestaurantID - 1]),
        },
      ],
    ];
  },
  MobileCodeSample_FD_Menu_List_sp({ RestaurantID, CustomerID }) {
    const rows = state.items
      .filter((i) => i.RestaurantID === Number(RestaurantID))
      .sort((a, b) => a.SortNo - b.SortNo)
      .map((i) => {
        const c = state.cart.find((x) => x.ItemID === i.ItemID && x.CustomerID === Number(CustomerID));
        return {
          ItemID: i.ItemID,
          ItemName: i.ItemName,
          SubTitle: `${money(i.Price)}  -  ${i.Category}${i.IsBestseller ? '  -  Bestseller' : ''}`,
          Description: i.Description,
          VegText: !i.IsAvailable ? 'Sold out' : i.IsVeg ? 'Veg' : 'Non-veg',
          ActionText: !i.IsAvailable ? '' : c ? `In cart: ${c.Qty}` : 'ADD +',
          ImageUrl: imageUrl(ITEM_KEYS[i.ItemID - 1]),
        };
      });
    return [rows];
  },
  MobileCodeSample_FD_Cart_Add_sp({ CustomerID, ItemID }) {
    const i = menuItem(ItemID);
    if (!customer(CustomerID)) return msg(1, 'Please sign in again.');
    if (!i) return msg(1, 'This item is no longer on the menu.');
    if (!restaurant(i.RestaurantID).IsOpen) return msg(1, 'This restaurant is closed now. Try another one.');
    if (!i.IsAvailable) return msg(1, `${i.ItemName} is sold out.`);
    const cid = Number(CustomerID);
    let note = '';
    if (cartOf(cid).some((c) => menuItem(c.ItemID).RestaurantID !== i.RestaurantID)) {
      state.cart = state.cart.filter((c) => c.CustomerID !== cid);
      note = ' Your earlier cart from another restaurant was cleared.';
    }
    const line = state.cart.find((c) => c.CustomerID === cid && c.ItemID === i.ItemID);
    if (line && line.Qty >= 10) return msg(1, `You can add up to 10 of ${i.ItemName}.`);
    if (line) line.Qty += 1;
    else state.cart.push({ CustomerID: cid, ItemID: i.ItemID, Qty: 1, AddedAt: now() });
    return msg(0, `Added ${i.ItemName} (${line ? line.Qty : 1} in cart).${note}`);
  },
  MobileCodeSample_FD_Cart_Remove_sp({ CustomerID, ItemID }) {
    const line = state.cart.find((c) => c.CustomerID === Number(CustomerID) && c.ItemID === Number(ItemID));
    if (!line) return msg(1, 'This item is not in your cart.');
    const name = menuItem(line.ItemID).ItemName;
    if (line.Qty === 1) {
      state.cart = state.cart.filter((c) => c !== line);
      return msg(0, `Removed ${name} from your cart.`);
    }
    line.Qty -= 1;
    return msg(0, `Removed one ${name} (${line.Qty} left).`);
  },
  MobileCodeSample_FD_Cart_Get_sp({ CustomerID }) {
    return [
      cartOf(CustomerID).map((c) => {
        const i = menuItem(c.ItemID);
        return { ItemID: i.ItemID, ItemName: i.ItemName, SubTitle: `${money(i.Price)} x ${c.Qty}`, AmountText: money(i.Price * c.Qty), VegText: i.IsVeg ? 'Veg' : 'Non-veg', ImageUrl: imageUrl(ITEM_KEYS[i.ItemID - 1]) };
      }),
    ];
  },
  MobileCodeSample_FD_Cart_Summary_sp({ CustomerID }) {
    const { count, total, rest } = cartTotals(CustomerID);
    const fee = count === 0 || freeDelivery(rest) ? 0 : SETTINGS.DeliveryFee;
    const tax = Math.round((total * SETTINGS.TaxPercent) / 100);
    const c = customer(CustomerID);
    return [
      [
        {
          RestaurantName: rest ? rest.RestaurantName : 'Your cart is empty',
          ItemCount: count,
          ItemTotalText: money(total),
          DeliveryFeeText: fee === 0 && count > 0 ? 'FREE' : money(fee),
          TaxText: money(tax),
          ToPayText: money(total + fee + tax),
          PlaceText: `Place order  -  ${money(total + fee + tax)}`,
          Address: (c && c.Address) || '',
          ShowPlace: count > 0,
          ShowEmpty: count === 0,
        },
      ],
    ];
  },
  MobileCodeSample_FD_Order_Place_sp({ CustomerID, Address, PaymentMode, Instructions }) {
    const none = { OrderID: null, OrderNo: '' };
    const { lines, count, total, rest } = cartTotals(CustomerID);
    const addr = String(Address ?? '').trim();
    const pay = String(PaymentMode ?? '')
      .trim()
      .toUpperCase();
    if (!count) return msg(1, 'Your cart is empty.', none);
    if (!rest.IsOpen) return msg(1, 'The restaurant has just closed. Try another one.', none);
    if (addr.length < 10) return msg(1, 'Enter the full delivery address.', none);
    if (!['COD', 'UPI'].includes(pay)) return msg(1, 'Choose how you will pay.', none);
    const fee = freeDelivery(rest) ? 0 : SETTINGS.DeliveryFee;
    const tax = Math.round((total * SETTINGS.TaxPercent) / 100);
    const riders = [
      ['Karthik', '9840011111'],
      ['Suresh', '9840022222'],
      ['Anbu', '9840033333'],
    ];
    const [RiderName, RiderPhone] = riders[state.orders.length % 3];
    const OrderID = Math.max(0, ...state.orders.map((o) => o.OrderID)) + 1;
    const order = {
      OrderID,
      OrderNo: `QB-${10000 + OrderID}`,
      CustomerID: Number(CustomerID),
      RestaurantID: rest.RestaurantID,
      ItemTotal: total,
      DeliveryFee: fee,
      Taxes: tax,
      ToPay: total + fee + tax,
      PaymentMode: pay,
      Address: addr,
      Instructions: String(Instructions ?? '').trim() || null,
      RiderName,
      RiderPhone,
      PlacedAt: now(),
      items: lines.map((l) => ({ ItemID: l.ItemID, ItemName: l.item.ItemName, Qty: l.Qty, Price: l.item.Price })),
    };
    state.orders.push(order);
    state.cart = state.cart.filter((c) => c.CustomerID !== Number(CustomerID));
    customer(CustomerID).Address = addr;
    return msg(0, `Order ${order.OrderNo} placed. ${money(order.ToPay)}${pay === 'COD' ? ' to pay on delivery.' : ' paid by UPI (demo).'}`, {
      OrderID,
      OrderNo: order.OrderNo,
    });
  },
  MobileCodeSample_FD_Order_Track_sp({ OrderID, CustomerID }) {
    const o = state.orders.find((x) => x.OrderID === Number(OrderID) && x.CustomerID === Number(CustomerID));
    if (!o) return [[]];
    const r = restaurant(o.RestaurantID);
    const s = S();
    const e = elapsed(o);
    const st = stageOf(e);
    const eta = Math.ceil((r.DeliveryMinutes * (5 * s - e)) / (5 * s));
    const rt = ratingOf(o.OrderID);
    const deliveredAt = new Date(o.PlacedAt.getTime() + 5 * s * 1000);
    return [
      [
        {
          OrderID: o.OrderID,
          OrderNo: o.OrderNo,
          RestaurantName: r.RestaurantName,
          RiderName: o.RiderName,
          RiderPhone: o.RiderPhone,
          Stage: st,
          StatusText: ['Order placed', 'Order accepted', 'Preparing your food', 'On the way', 'Delivered'][st],
          DetailText: [
            `Waiting for ${r.RestaurantName} to accept your order.`,
            `${r.RestaurantName} has accepted your order.`,
            `${r.RestaurantName} is preparing your food. ${o.RiderName} will pick it up soon.`,
            `${o.RiderName} has picked up your order and is on the way.`,
            `Delivered at ${time(deliveredAt)}. Enjoy your meal!`,
          ][st],
          EtaText: st === 4 ? 'Delivered' : `Arriving in ${Math.max(1, eta)} min`,
          Progress: st < 3 ? 0 : st === 4 ? 100 : Math.floor(((e - 3 * s) * 100) / (2 * s)),
          RouteNo: r.RouteNo,
          StartLabel: r.RestaurantName,
          HomeLabel: 'Home',
          RiderLabel: `${o.RiderName} (rider)`,
          ShowRider: st >= 3,
          ShowRate: st === 4 && !rt,
          RatedText: rt ? `You rated this order ${rt.FoodRating}/5 for food and ${rt.DeliveryRating}/5 for delivery. Thank you!` : '',
          ShowRated: Boolean(rt),
          ItemsText: [...o.items]
            .sort((a, b) => a.ItemName.localeCompare(b.ItemName))
            .map((i) => `${i.Qty} x ${i.ItemName}`)
            .join(', '),
          PaymentText: `${money(o.ToPay)}${o.PaymentMode === 'COD' ? ' - Cash on delivery' : ' - Paid by UPI'}`,
          Address: o.Address,
        },
      ],
    ];
  },
  MobileCodeSample_FD_Order_Steps_sp({ OrderID }) {
    const o = state.orders.find((x) => x.OrderID === Number(OrderID));
    if (!o) return [[]];
    const s = S();
    const st = stageOf(elapsed(o));
    const name = restaurant(o.RestaurantID).RestaurantName;
    const steps = [
      [1, 'Order placed', `We have sent your order to ${name}.`, 0, 0],
      [2, 'Order accepted', `${name} accepted your order.`, 1, s],
      [3, 'Preparing', 'Your food is being prepared.', 2, 2 * s],
      [4, 'Picked up', `${o.RiderName} picked up your order.`, 3, 3 * s],
      [5, 'Delivered', 'Enjoy your meal!', 4, 5 * s],
    ];
    return [
      steps
        .filter(([, , , stage]) => stage <= st)
        .reverse()
        .map(([StepNo, StepName, StepText, , at]) => ({ StepNo, StepName, StepText, StepTime: time(new Date(o.PlacedAt.getTime() + at * 1000)) })),
    ];
  },
  MobileCodeSample_FD_Order_Rate_sp({ OrderID, CustomerID, FoodRating, DeliveryRating, Remarks }) {
    const o = state.orders.find((x) => x.OrderID === Number(OrderID) && x.CustomerID === Number(CustomerID));
    if (!o) return msg(1, 'Order not found.');
    if (stageOf(elapsed(o)) < 4) return msg(1, 'You can rate the order after it is delivered.');
    if (ratingOf(o.OrderID)) return msg(1, 'You have already rated this order.');
    const f = Number(FoodRating);
    const d = Number(DeliveryRating);
    if (!Number.isInteger(f) || f < 1 || f > 5) return msg(1, 'Rate the food from 1 to 5 stars.');
    if (!Number.isInteger(d) || d < 1 || d > 5) return msg(1, 'Rate the delivery from 1 to 5 stars.');
    state.ratings.push({ OrderID: o.OrderID, FoodRating: f, DeliveryRating: d, Remarks: String(Remarks ?? '').trim() || null });
    return msg(0, 'Thank you for rating your order!');
  },
};

const p = (name, type, maxLength) => ({ name, type, maxLength, precision: type === 'int' ? 10 : 0, scale: 0, isOutput: false });
/** Parameters of the mocked procedures, as sys.parameters describes them (same as the SQL script). */
const PARAMETERS = {
  MobileCodeSample_FD_Otp_Send_sp: [p('Mobile', 'nvarchar', 20)],
  MobileCodeSample_FD_Otp_Verify_sp: [p('Mobile', 'nvarchar', 20), p('Otp', 'nvarchar', 10)],
  MobileCodeSample_FD_Home_Get_sp: [p('CustomerID', 'int', 4)],
  MobileCodeSample_FD_Restaurant_List_sp: [p('Search', 'nvarchar', 100)],
  MobileCodeSample_FD_Restaurant_Get_sp: [p('RestaurantID', 'int', 4), p('CustomerID', 'int', 4)],
  MobileCodeSample_FD_Menu_List_sp: [p('RestaurantID', 'int', 4), p('CustomerID', 'int', 4)],
  MobileCodeSample_FD_Cart_Add_sp: [p('CustomerID', 'int', 4), p('ItemID', 'int', 4)],
  MobileCodeSample_FD_Cart_Remove_sp: [p('CustomerID', 'int', 4), p('ItemID', 'int', 4)],
  MobileCodeSample_FD_Cart_Get_sp: [p('CustomerID', 'int', 4)],
  MobileCodeSample_FD_Cart_Summary_sp: [p('CustomerID', 'int', 4)],
  MobileCodeSample_FD_Order_Place_sp: [p('CustomerID', 'int', 4), p('Address', 'nvarchar', 300), p('PaymentMode', 'nvarchar', 10), p('Instructions', 'nvarchar', 200)],
  MobileCodeSample_FD_Order_Track_sp: [p('OrderID', 'int', 4), p('CustomerID', 'int', 4)],
  MobileCodeSample_FD_Order_Steps_sp: [p('OrderID', 'int', 4)],
  MobileCodeSample_FD_Order_Rate_sp: [p('OrderID', 'int', 4), p('CustomerID', 'int', 4), p('FoodRating', 'int', 4), p('DeliveryRating', 'int', 4), p('Remarks', 'nvarchar', 500)],
};

const PROCEDURES = Object.keys(procedures);
const set = (rows) => ({ rowCount: rows.length, columns: rows.length ? Object.keys(rows[0]) : [], rows, truncated: false });

/** Runs a mocked procedure. inputs: { ParamName: value } (no @). */
function execute(procedureName, inputs = {}) {
  const fn = procedures[procedureName];
  if (!fn) throw new Error(`Procedure ${procedureName} is not part of the QuickBite mock.`);
  const start = Date.now();
  const recordsets = fn(inputs);
  return { durationMs: Date.now() - start, resultSets: recordsets.map(set), truncated: false, warning: 'Mock data (QuickBite). Kept in memory until the server restarts.' };
}

/** Tests: replace the clock (fn returns a Date); call with no argument to go back to the real time. */
function setClock(fn) {
  clock = fn || (() => new Date());
}

module.exports = { execute, reset, setClock, PROCEDURES, PARAMETERS, SETTINGS, state: () => state };
