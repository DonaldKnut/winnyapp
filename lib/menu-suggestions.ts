export type MenuSuggestion = { name: string; description: string };

const suggestions: Record<string, MenuSuggestion[]> = {
  Bowls: [
    { name: "Seasonal harvest bowl", description: "Seasonal grains, crisp vegetables and a bright house dressing." },
    { name: "Grilled chicken bowl", description: "Grilled chicken, herbed rice, fresh greens and lemon sauce." },
    { name: "Roasted veggie bowl", description: "Slow-roasted vegetables, fluffy grains and creamy tahini." }
  ],
  Burgers: [
    { name: "Classic house burger", description: "A juicy patty with fresh lettuce, tomato and our house sauce." },
    { name: "Crispy chicken burger", description: "Crispy chicken, crunchy slaw and a tangy signature sauce." },
    { name: "Garden veggie burger", description: "A hearty veggie patty with crisp greens and a toasted bun." }
  ],
  Pizza: [
    { name: "Margherita pizza", description: "Tomato, mozzarella, fresh basil and a drizzle of olive oil." },
    { name: "Garden veggie pizza", description: "Seasonal vegetables, melted cheese and a golden crust." },
    { name: "Spicy chicken pizza", description: "Seasoned chicken, peppers and a little house-made chilli sauce." }
  ],
  Salads: [
    { name: "Market garden salad", description: "Crisp seasonal greens, market vegetables and house vinaigrette." },
    { name: "Avocado grain salad", description: "Creamy avocado, hearty grains, fresh herbs and citrus dressing." },
    { name: "Chicken caesar salad", description: "Grilled chicken, crisp lettuce, parmesan and creamy dressing." }
  ],
  Desserts: [
    { name: "Seasonal fruit cake", description: "Soft vanilla sponge topped with fresh seasonal fruit." },
    { name: "Chocolate brownie", description: "Rich, fudgy chocolate brownie baked fresh in our kitchen." },
    { name: "Creamy house pudding", description: "A smooth, comforting pudding finished with a sweet topping." }
  ],
  Drinks: [
    { name: "Fresh citrus cooler", description: "Freshly squeezed citrus, chilled and lightly sweetened." },
    { name: "House fruit smoothie", description: "Blended seasonal fruit for a cool, refreshing drink." },
    { name: "Iced house tea", description: "Fresh-brewed tea served over ice with a citrus twist." }
  ],
  Sides: [
    { name: "Crispy seasoned fries", description: "Golden, crispy fries tossed with our house seasoning." },
    { name: "Herb-roasted vegetables", description: "Seasonal vegetables roasted with fresh herbs." },
    { name: "House slaw", description: "Crunchy cabbage and vegetables tossed in a creamy dressing." }
  ],
  African: [
    { name: "Jollof rice", description: "Tomato and pepper-seasoned rice, slow-cooked with fragrant spices." },
    { name: "Beef suya skewers", description: "Grilled beef coated in a warming ground-peanut spice blend." },
    { name: "Egusi soup", description: "Melon-seed soup with leafy greens and a rich, savory base." }
  ],
  Nigerian: [
    { name: "Party jollof rice", description: "Smoky, tomato-rich rice with classic Nigerian spices." },
    { name: "Egusi soup with pounded yam", description: "A hearty melon-seed soup served with smooth pounded yam." },
    { name: "Chicken suya", description: "Grilled chicken seasoned with a bold, nutty yaji spice." }
  ],
  "Jollof Rice": [
    { name: "Classic jollof rice", description: "Tomato and pepper-seasoned rice simmered with fragrant spices." },
    { name: "Smoky party jollof", description: "Nigerian-style jollof rice with a deep, smoky finish." },
    { name: "Jollof rice with grilled chicken", description: "Spiced rice paired with tender grilled chicken." }
  ],
  "Egusi Soup": [
    { name: "Egusi with pounded yam", description: "Melon-seed soup with leafy greens, served with pounded yam." },
    { name: "Egusi with assorted meat", description: "A rich egusi stew with greens and a savory assortment of meat." },
    { name: "Vegetable egusi", description: "Melon-seed soup simmered with leafy greens and peppers." }
  ],
  Suya: [
    { name: "Beef suya skewers", description: "Grilled beef coated in a warming ground-peanut yaji spice." },
    { name: "Chicken suya", description: "Juicy grilled chicken seasoned with Nigerian suya spice." },
    { name: "Suya sharing plate", description: "Sliced suya served with onions, tomatoes and fresh greens." }
  ],
  "Pounded Yam": [
    { name: "Pounded yam with egusi", description: "Smooth pounded yam served with rich melon-seed soup." },
    { name: "Pounded yam with efo riro", description: "Soft pounded yam paired with a peppery spinach stew." },
    { name: "Pounded yam with ogbono", description: "A comforting pairing with savory, draw-style ogbono soup." }
  ],
  "Moi Moi": [
    { name: "Classic moi moi", description: "Steamed bean pudding blended with peppers, onion and seasoning." },
    { name: "Moi moi with egg", description: "Soft bean pudding with a seasoned egg center." },
    { name: "Moi moi and jollof rice", description: "Steamed bean pudding served alongside fragrant jollof rice." }
  ],
  Akara: [
    { name: "Classic akara", description: "Crisp Nigerian bean fritters with a soft, savory center." },
    { name: "Akara breakfast plate", description: "Fresh akara served with warm pap and a pepper sauce." },
    { name: "Spiced akara bites", description: "Small bean fritters seasoned with onion and fresh peppers." }
  ],
  "Ofada Rice": [
    { name: "Ofada rice with ayamase", description: "Local rice served with a bold green pepper sauce." },
    { name: "Ofada rice with grilled chicken", description: "Fragrant local rice paired with tender grilled chicken." },
    { name: "Ofada rice and plantain", description: "Local rice with savory sauce and sweet fried plantain." }
  ],
  "Pepper Soup": [
    { name: "Goat meat pepper soup", description: "A warming, aromatic broth with goat meat and pepper-soup spices." },
    { name: "Catfish pepper soup", description: "Fresh catfish simmered in a fragrant, spicy broth." },
    { name: "Chicken pepper soup", description: "Tender chicken in a light broth with warming spices." }
  ],
  "Chin Chin": [
    { name: "Classic chin chin", description: "Crunchy, golden Nigerian fried dough bites." },
    { name: "Coconut chin chin", description: "Crisp chin chin with a gentle coconut flavor." },
    { name: "Spiced chin chin", description: "Crunchy snack bites with a hint of warm spice." }
  ]
};

export function getMenuSuggestions(category: string): MenuSuggestion[] {
  return suggestions[category] ?? suggestions.Bowls;
}
