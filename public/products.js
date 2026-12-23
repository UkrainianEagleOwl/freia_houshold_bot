// Common shopping items for suggestions while typing: [Ukrainian, English, German].
// Typing in any of the three languages finds the item; it is added in the language you typed.
export const PRODUCTS = [
  // dairy & eggs
  ["Молоко", "Milk", "Milch"], ["Кефір", "Kefir", "Kefir"], ["Йогурт", "Yogurt", "Joghurt"], ["Сметана", "Sour cream", "Schmand"],
  ["Вершки", "Cream", "Sahne"], ["Масло вершкове", "Butter", "Butter"], ["Сир твердий", "Cheese", "Käse"], ["Сир кисломолочний", "Cottage cheese", "Quark"],
  ["Моцарела", "Mozzarella", "Mozzarella"], ["Пармезан", "Parmesan", "Parmesan"], ["Фета", "Feta", "Feta"], ["Яйця", "Eggs", "Eier"],
  ["Ряжанка", "Baked milk", "Dickmilch"], ["Сирки", "Curd snacks", "Quarkriegel"],
  // bread & bakery
  ["Хліб", "Bread", "Brot"], ["Батон", "Baguette", "Baguette"], ["Булочки", "Bread rolls", "Brötchen"], ["Лаваш", "Flatbread", "Fladenbrot"],
  ["Тортильї", "Tortillas", "Tortillas"], ["Тост", "Toast bread", "Toastbrot"], ["Круасани", "Croissants", "Croissants"],
  // grains, pasta, baking
  ["Гречка", "Buckwheat", "Buchweizen"], ["Рис", "Rice", "Reis"], ["Макарони", "Pasta", "Nudeln"], ["Спагеті", "Spaghetti", "Spaghetti"],
  ["Вівсянка", "Oats", "Haferflocken"], ["Пшоно", "Millet", "Hirse"], ["Булгур", "Bulgur", "Bulgur"], ["Кускус", "Couscous", "Couscous"],
  ["Борошно", "Flour", "Mehl"], ["Цукор", "Sugar", "Zucker"], ["Сіль", "Salt", "Salz"], ["Дріжджі", "Yeast", "Hefe"],
  ["Розпушувач", "Baking powder", "Backpulver"], ["Крохмаль", "Starch", "Stärke"], ["Пластівці", "Cereal", "Müsli"], ["Мюслі", "Muesli", "Müsli"],
  // meat & fish
  ["Курка", "Chicken", "Hähnchen"], ["Куряче філе", "Chicken breast", "Hähnchenbrust"], ["Свинина", "Pork", "Schweinefleisch"],
  ["Яловичина", "Beef", "Rindfleisch"], ["Фарш", "Minced meat", "Hackfleisch"], ["Ковбаса", "Sausage", "Wurst"], ["Сосиски", "Hot dogs", "Würstchen"],
  ["Шинка", "Ham", "Schinken"], ["Бекон", "Bacon", "Speck"], ["Сало", "Salo", "Speck"], ["Індичка", "Turkey", "Pute"],
  ["Риба", "Fish", "Fisch"], ["Лосось", "Salmon", "Lachs"], ["Оселедець", "Herring", "Hering"], ["Тунець", "Tuna", "Thunfisch"], ["Креветки", "Shrimps", "Garnelen"],
  // vegetables
  ["Картопля", "Potatoes", "Kartoffeln"], ["Цибуля", "Onions", "Zwiebeln"], ["Часник", "Garlic", "Knoblauch"], ["Морква", "Carrots", "Karotten"],
  ["Буряк", "Beetroot", "Rote Bete"], ["Капуста", "Cabbage", "Kohl"], ["Помідори", "Tomatoes", "Tomaten"], ["Огірки", "Cucumbers", "Gurken"],
  ["Перець", "Bell pepper", "Paprika"], ["Кабачок", "Zucchini", "Zucchini"], ["Баклажан", "Eggplant", "Aubergine"], ["Броколі", "Broccoli", "Brokkoli"],
  ["Цвітна капуста", "Cauliflower", "Blumenkohl"], ["Гриби", "Mushrooms", "Pilze"], ["Салат", "Lettuce", "Salat"], ["Шпинат", "Spinach", "Spinat"],
  ["Кріп", "Dill", "Dill"], ["Петрушка", "Parsley", "Petersilie"], ["Зелена цибуля", "Spring onions", "Frühlingszwiebeln"], ["Кукурудза", "Corn", "Mais"],
  ["Горошок", "Peas", "Erbsen"], ["Квасоля", "Beans", "Bohnen"], ["Авокадо", "Avocado", "Avocado"], ["Імбир", "Ginger", "Ingwer"],
  // fruit
  ["Яблука", "Apples", "Äpfel"], ["Банани", "Bananas", "Bananen"], ["Апельсини", "Oranges", "Orangen"], ["Мандарини", "Tangerines", "Mandarinen"],
  ["Лимон", "Lemon", "Zitrone"], ["Груші", "Pears", "Birnen"], ["Виноград", "Grapes", "Trauben"], ["Полуниця", "Strawberries", "Erdbeeren"],
  ["Ягоди", "Berries", "Beeren"], ["Ківі", "Kiwi", "Kiwi"], ["Персики", "Peaches", "Pfirsiche"], ["Кавун", "Watermelon", "Wassermelone"],
  // pantry
  ["Олія", "Oil", "Öl"], ["Оливкова олія", "Olive oil", "Olivenöl"], ["Оцет", "Vinegar", "Essig"], ["Майонез", "Mayonnaise", "Mayonnaise"],
  ["Кетчуп", "Ketchup", "Ketchup"], ["Гірчиця", "Mustard", "Senf"], ["Соєвий соус", "Soy sauce", "Sojasoße"], ["Томатна паста", "Tomato paste", "Tomatenmark"],
  ["Консерви", "Canned food", "Konserven"], ["Мед", "Honey", "Honig"], ["Варення", "Jam", "Marmelade"], ["Горіхи", "Nuts", "Nüsse"],
  ["Спеції", "Spices", "Gewürze"], ["Чорний перець", "Black pepper", "Schwarzer Pfeffer"], ["Лавровий лист", "Bay leaves", "Lorbeerblätter"],
  // drinks & sweets
  ["Вода", "Water", "Wasser"], ["Мінералка", "Sparkling water", "Sprudelwasser"], ["Сік", "Juice", "Saft"], ["Кава", "Coffee", "Kaffee"],
  ["Чай", "Tea", "Tee"], ["Какао", "Cocoa", "Kakao"], ["Пиво", "Beer", "Bier"], ["Вино", "Wine", "Wein"],
  ["Шоколад", "Chocolate", "Schokolade"], ["Печиво", "Cookies", "Kekse"], ["Цукерки", "Sweets", "Süßigkeiten"], ["Морозиво", "Ice cream", "Eis"],
  ["Чипси", "Chips", "Chips"], ["Торт", "Cake", "Kuchen"],
  // frozen & ready
  ["Пельмені", "Dumplings", "Pelmeni"], ["Вареники", "Varenyky", "Wareniki"], ["Піца", "Pizza", "Pizza"], ["Заморожені овочі", "Frozen vegetables", "Tiefkühlgemüse"],
  // household
  ["Туалетний папір", "Toilet paper", "Toilettenpapier"], ["Паперові рушники", "Paper towels", "Küchenrolle"], ["Серветки", "Napkins", "Servietten"],
  ["Пакети для сміття", "Trash bags", "Müllbeutel"], ["Засіб для посуду", "Dish soap", "Spülmittel"], ["Таблетки для посудомийки", "Dishwasher tabs", "Spülmaschinentabs"],
  ["Пральний порошок", "Laundry detergent", "Waschmittel"], ["Кондиціонер для білизни", "Fabric softener", "Weichspüler"], ["Губки", "Sponges", "Schwämme"],
  ["Засіб для чищення", "Cleaner", "Reiniger"], ["Фольга", "Aluminium foil", "Alufolie"], ["Харчова плівка", "Cling film", "Frischhaltefolie"],
  ["Пергамент", "Baking paper", "Backpapier"], ["Батарейки", "Batteries", "Batterien"], ["Лампочка", "Light bulb", "Glühbirne"],
  // personal care
  ["Мило", "Soap", "Seife"], ["Шампунь", "Shampoo", "Shampoo"], ["Гель для душу", "Shower gel", "Duschgel"], ["Зубна паста", "Toothpaste", "Zahnpasta"],
  ["Зубні щітки", "Toothbrushes", "Zahnbürsten"], ["Дезодорант", "Deodorant", "Deo"], ["Крем для рук", "Hand cream", "Handcreme"],
  ["Ватні диски", "Cotton pads", "Wattepads"], ["Прокладки", "Pads", "Binden"], ["Бритви", "Razors", "Rasierer"],
  // Freia
  ["Корм для Фреї", "Cat food", "Katzenfutter"], ["Сухий корм", "Dry cat food", "Trockenfutter"], ["Вологий корм", "Wet cat food", "Nassfutter"],
  ["Наповнювач", "Cat litter", "Katzenstreu"], ["Смаколики для Фреї", "Cat treats", "Katzenleckerli"],
];
