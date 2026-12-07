import { type InsertRestaurant, type InsertSpecial } from "@shared/schema";

export function getChappaquaRestaurants(): InsertRestaurant[] {
  return [
    {
      name: "Basso by PXK",
      cuisine: "italian",
      description: "Contemporary Italian cuisine by Chef Peter X. Kelly. Known for fresh pasta, seasonal ingredients, and an extensive wine list in an elegant setting.",
      address: "11 King Street, Chappaqua, NY",
      phone: "(914) 238-8600",
      website: "https://bassobypxk.com/",
      priceRange: "$$$",
      hours: "Tue-Sun 5-10pm, Brunch Sun 11:30am-2:30pm",
      imageUrl: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=600&q=80",
    },
    {
      name: "The Kittle House Inn & Restaurant",
      cuisine: "american",
      description: "Historic farm-to-table dining in a restored 1790s inn. Wine Spectator award winner featuring locally sourced ingredients and scenic garden views.",
      address: "11 Kittle Road, Chappaqua, NY",
      phone: "(914) 666-8044",
      website: "https://www.thekittlehouseinn.com/",
      priceRange: "$$$$",
      hours: "Tue-Sat 5:30-9pm, Sun Brunch 11am-2pm",
      imageUrl: "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=600&q=80",
    },
    {
      name: "Quaker Hill Tavern",
      cuisine: "american",
      description: "Family-friendly neighborhood tavern serving classic American comfort food. A local favorite for casual dining with a welcoming atmosphere.",
      address: "61 North Bedford Road, Chappaqua, NY",
      phone: "(914) 238-9925",
      website: "https://quakerhilltavern.net/",
      priceRange: "$$",
      hours: "Mon-Sun 11:30am-10pm",
      imageUrl: "https://images.unsplash.com/photo-1466978913421-dad2ebd01d17?w=600&q=80",
    },
    {
      name: "Le Jardin du Roi",
      cuisine: "french",
      description: "French bistro with a twist. Award-winning BBQ meets French cuisine with all-day breakfast options and garden seating.",
      address: "95 King Street, Chappaqua, NY",
      phone: "(914) 238-1368",
      website: "https://lejardinchappaqua.com/",
      priceRange: "$$",
      hours: "Mon-Sat 8am-9pm, Sun 8am-4pm",
      imageUrl: "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=600&q=80",
    },
    {
      name: "Bia American Kitchen",
      cuisine: "american",
      description: "Modern American cuisine featuring seasonal menus, craft cocktails, and a contemporary dining experience in the heart of Chappaqua.",
      address: "King Street, Chappaqua, NY",
      phone: "(914) 238-2424",
      website: "https://biaamericankitchen.com/",
      priceRange: "$$",
      hours: "Tue-Sun 5-10pm",
      imageUrl: "https://images.unsplash.com/photo-1544025162-d76694265947?w=600&q=80",
    },
    {
      name: "Mentor's Mediterranean Steakhouse",
      cuisine: "mediterranean",
      description: "Upscale Mediterranean dining featuring prime dry-aged steaks and fresh seafood with Piedmont influences. Perfect for special occasions.",
      address: "Chappaqua, NY",
      phone: "(914) 238-9600",
      priceRange: "$$$$",
      hours: "Wed-Sun 5-10pm",
      imageUrl: "https://images.unsplash.com/photo-1544025162-d76694265947?w=600&q=80",
    },
  ];
}

// Specials are shown only when they come from the restaurant itself (its
// website or a direct submission). None are verified yet, so none are listed;
// the Dining & Specials page shows its "check back soon" state.
export function getRestaurantSpecials(_restaurantIds: Map<string, string>): InsertSpecial[] {
  return [];
}
