-- The first three are DidiGood's own products and prices. The four without a price
-- were listed on the site as "ask us". Rows with needs_review carry an estimated price.
insert into products (slug, name, description, category, size, price, image, needs_review, sort) values
('hand-sanitizer', 'Hand Sanitizer', 'For clean hands when soap and water aren’t close by.', 'soaps', '', 2499, 'assets/images/hand-sanitizer.webp', false, 1),
('concentrated-bleach', 'Concentrated Bleach', 'Liquid bleach that disinfects and whitens. Never mix it with toilet cleaner or any other product.', 'cleaners', '', 3499, 'assets/images/concentrated-bleach.webp', false, 2),
('toilet-cleaner', 'Toilet Cleaner', 'Disinfects and freshens the bowl. The angled neck reaches under the rim. Never mix it with bleach.', 'cleaners', '', 1499, 'assets/images/toilet-cleaner.webp', false, 3),
('glass-cleaner', 'Glass Cleaner', 'Trigger spray for windows, mirrors and glass tables. Wipe with a dry cloth for a clear finish. Never mix it with bleach.', 'cleaners', '', 3500, 'assets/images/glass-cleaner.webp', true, 4),
('laundry-detergent', 'Laundry Detergent', 'Liquid detergent for everyday washing, by hand or in the machine.', 'soaps', '', 6500, 'assets/images/laundry-detergent.webp', true, 5),
('hand-soap', 'Hand Soap', 'Pump bottle soap for the bathroom or kitchen sink.', 'soaps', '', 2500, 'assets/images/hand-soap.webp', true, 6),
('rubber-gloves', 'Rubber Gloves', 'Textured gloves that keep hands dry and away from harsh cleaners.', 'tools', 'One pair', 2000, 'assets/images/rubber-gloves.webp', true, 7),
('scouring-sponges', 'Scouring Sponges', 'Soft on one side for glasses, rough on the other for burnt pots.', 'tools', 'Pack of 2', 1200, 'assets/images/scouring-sponges.webp', true, 8),
('dish-brush', 'Dish Brush', 'Long handle and stiff bristles for pots, pans and bottles.', 'tools', '', 2500, 'assets/images/dish-brush.webp', true, 9),
('scrubbing-gloves', 'Scrubbing Gloves', 'Silicone gloves with built-in bristles, so you can wash and scrub without a sponge.', 'tools', 'One pair', 4500, 'assets/images/scrubbing-gloves.webp', true, 10),
('spray-bottle', 'Spray Bottle', 'Empty refillable bottle for water or diluted cleaner. Label it with what’s inside.', 'tools', '', 2500, 'assets/images/spray-bottle.webp', true, 11),
('straw-broom', 'Straw Broom', 'Long-handled broom for floors, porches and compounds.', 'tools', '', 4500, 'assets/images/straw-broom.webp', true, 12),
('liquid-soap', 'Liquid Soap', 'Our own liquid soap. Ask us for sizes and prices.', 'soaps', '', null, '', false, 20),
('izal-disinfectant', 'Izal Disinfectant', 'Strong disinfectant for drains, bathrooms and outdoor areas. Ask us for sizes and prices.', 'cleaners', '', null, '', false, 21),
('disinfectant-cleaner', 'Disinfectant Cleaner', 'Cleans and disinfects surfaces around the home. Ask us for sizes and prices.', 'cleaners', '', null, '', false, 22),
('floor-cleaner', 'Floor Cleaner', 'For tiled and hard floors. Ask us for sizes and prices.', 'cleaners', '', null, '', false, 23);
