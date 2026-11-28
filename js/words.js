// Curated from the author's sister word games; regenerate candidates with scripts/extract-words.mjs.
//
// House rules (enforced by scripts/check-words.mjs):
//  - drawable in about a minute on a phone, with no letters, numbers or symbols;
//    concrete nouns, visible actions and simple scenes only;
//  - lowercase [a-z], space, hyphen, apostrophe; at most two words, 20 characters
//    (Bollywood titles may contain digits);
//  - "display|alt" entries show the first spelling and accept every spelling;
//  - each word lives in exactly one category (first listed category wins);
//  - difficulty: easy = an everyday single object a child could draw; medium = needs
//    detail or context, or is less common; hard = a scene, an action, or two ideas.

const L = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);

export const CATEGORIES = [
  {
    id: 'animals', name: 'Animals', words: {
      easy: L(`cat, dog, fish, bird, cow, pig, horse, duck, frog, bee, snake, spider, lion, tiger, bear, rabbit,
        elephant, monkey, sheep, chicken, mouse, turtle, butterfly, snail, ant, owl, penguin, whale, shark,
        giraffe, zebra, crab, goat, fox, dolphin, worm, bunny, puppy, kitten, goldfish`),
      medium: L(`kangaroo, camel, crocodile, flamingo, parrot, peacock, octopus, squirrel, hedgehog, panda, koala,
        gorilla, deer, donkey, eagle, wolf, goose, seal, starfish, seahorse, lobster, scorpion, dragonfly,
        rhino, hippo, cheetah, leopard, walrus, jellyfish, ladybug, bull, ostrich, otter, llama, sloth,
        toucan, swan, pelican, rooster, caterpillar, polar bear, raccoon, beaver, bison, moose, turkey,
        hamster, lizard, tortoise, hawk, moth, wasp, slug, toad, panther, mule, eel`),
      hard: L(`platypus, meerkat, mongoose, chameleon, narwhal, armadillo, anteater, porcupine, mosquito,
        king cobra, hermit crab, praying mantis, flying squirrel, bat, vulture, lemur, yak, hyena, gecko,
        iguana, dung beetle, beehive, mammoth, orca`),
    },
  },
  {
    id: 'food', name: 'Food & Drink', words: {
      easy: L(`apple, banana, bread, cake, cheese, egg, pizza, ice cream, cookie, carrot, milk, grape, cherry,
        lemon, orange, pear, strawberry, watermelon, pineapple, popcorn, donut|doughnut, sandwich, burger,
        fries|french fries, hot dog, corn, potato, tomato, onion, candy|sweets, lollipop, cupcake, pancake,
        waffle, soup, rice, coffee, tea, juice, honey, butter, peanut, mushroom, pumpkin`),
      medium: L(`sushi, taco, spaghetti, noodles, croissant, pretzel, dumpling, pie, sausage, bacon, omelette|omelet,
        toast, muffin, bagel, coconut, mango, peach, plum, avocado, cucumber, broccoli, lettuce, garlic,
        pepper, cinnamon, chocolate, jelly, pudding, smoothie, milkshake, lasagna, burrito, nachos, cereal,
        oatmeal, porridge, pasta, curry, stew, popsicle, cotton candy, gingerbread, caramel, yogurt|yoghurt,
        olive, pickle, ketchup, mustard, wine, beer, spinach, celery, radish, turnip, walnut, almond, fig,
        melon, berry, tofu, sprinkles, pea, bean, chicken leg, apple pie`),
      hard: L(`birthday cake, picnic, barbecue, sundae, baked potato, fortune cookie, spaghetti dinner, salad bowl,
        cheeseburger, margarine, marmalade, baklava, brownie, sorbet, truffle, gelato, sashimi, brisket,
        wedding cake, candy cane`),
    },
  },
  {
    id: 'objects', name: 'Household Objects', words: {
      easy: L(`key, cup, spoon, fork, knife, plate, bowl, bed, chair, table, lamp, clock, book, pen, pencil,
        scissors, umbrella, broom, bucket, candle, door, window, mirror, pillow, toothbrush, comb, soap,
        towel, bottle, jar, box, bag, backpack, ladder, hammer, rope, flag, bell, coin, envelope, crayon,
        eraser, ruler, notebook, teapot, mug, wallet, blanket, ball, balloon, toy car, doll, teddy bear,
        bathtub, toilet, sink, stairs, fence, couch|sofa`),
      medium: L(`kettle, mop, stapler, thermos, vacuum, curtain, cushion, drawer, shelf, stool, handkerchief, napkin,
        screwdriver, pliers, saw, nail, screw, tape, glue, magnifying glass, needle, thimble, lantern,
        wheelbarrow, flashlight, remote control, globe, chalkboard, lunchbox, water bottle, light bulb,
        padlock, razor, tweezers, blender, toaster, iron, fan, heater, rolling pin, ladle, spatula, colander,
        grater, whisk, frying pan, faucet, hanger, clothespin, doormat, birdcage, picture frame, trash can,
        rocking chair, dustpan, mattress, cradle, hammock, vase, basket, bench, barrel, chain, brush,
        paper clip, scale, switch, toolbox, shower, trophy, medal, calendar, bookshelf, sponge, tray, cork,
        shovel, rake, axe, drill, ribbon, necklace, wand, puzzle`),
      hard: L(`hourglass, corkscrew, ironing board, washing machine, bunk bed, welcome mat, bubble wrap,
        sewing machine, cuckoo clock, grandfather clock, jack-in-the-box, snow globe, lava lamp, teabag,
        piggy bank, tape measure, pocket watch, wind chime, spinning top, jigsaw puzzle, board game,
        dreamcatcher`),
    },
  },
  {
    id: 'clothing', name: 'Clothing', words: {
      easy: L(`hat, shoe, sock, shirt, dress, pants, shorts, skirt, jacket, coat, glove, scarf, boot, belt, button,
        sweater, cap, jeans, sandal, sneaker|trainer, pyjamas|pajamas`),
      medium: L(`helmet, hoodie, mitten, necktie, pocket, raincoat, apron, shoelace, zipper, bow tie, tuxedo, kilt,
        turban, poncho, cape, sunglasses, glasses, bracelet, earring, crown, top hat, bikini, vest,
        suspenders, swimsuit, flip flops, high heels, wig`),
      hard: L(`wardrobe, uniform, wedding dress, ballet shoes, ski boots, snow suit, ugly sweater, lab coat,
        cowboy hat, scuba mask, bathrobe`),
    },
  },
  {
    id: 'nature', name: 'Nature & Weather', words: {
      easy: L(`sun, moon, star, cloud, rain, snow, tree, flower, leaf, grass, rainbow, mountain, river, lake, ocean,
        sea, beach, sand, rock, wind, fire, ice, island, volcano, planet, earth, sky, lightning, shell, seed`),
      medium: L(`waterfall, forest, desert, cactus, canyon, cave, cliff, comet, crystal, dune, fern, frost, galaxy,
        glacier, hurricane, iceberg, icicle, meadow, moss, pebble, petal, pond, puddle, root, shore,
        snowflake, storm, stream, sunrise, sunset, swamp, thunder, tornado, valley, rapids, branch, bush,
        palm tree, pine tree, log, lava, mist, fog, hail, breeze, blossom, bamboo, coral, oasis, lagoon,
        crater, boulder, eclipse`),
      hard: L(`avalanche, blizzard, geyser, whirlpool, reef, meteor shower, northern lights, shooting star,
        full moon, sandstorm, forest fire, flood, tsunami, tidal wave, rainstorm, snowman, campfire, bonfire,
        sprout, tide pool, monsoon`),
    },
  },
  {
    id: 'places', name: 'Places & Buildings', words: {
      easy: L(`house, school, castle, church, hospital, farm, park, zoo, bridge, tower, barn, tent, igloo, shop,
        hotel, library, airport, garden, cabin, road, fountain, statue, gate, hut`),
      medium: L(`lighthouse, windmill, museum, cinema, bakery, bank, aquarium, stadium, playground, restaurant,
        temple, palace, pyramid, skyscraper, observatory, greenhouse, harbour|harbor, pier, tunnel, mosque,
        cathedral, treehouse, bungalow, mansion, factory, garage, kitchen, bathroom, bedroom, attic, balcony,
        chimney, porch, fire station, police station, post office, train station, bus stop, gas station,
        pharmacy, laundromat, vineyard, orchard, mall, market, cottage, ranch, dungeon, monastery, jail`),
      hard: L(`drawbridge, amusement park, parking lot, gas pump, drive-in, ice rink, water park, haunted house,
        town square, construction site, bowling alley, swimming pool, campsite, tree fort, dog house,
        doll house, bird house, crosswalk, roundabout, eiffel tower, leaning tower, great wall, taj mahal,
        big ben`),
    },
  },
  {
    id: 'transport', name: 'Vehicles & Travel', words: {
      easy: L(`car, bus, train, truck, bicycle|bike, boat, ship, airplane|aeroplane, helicopter, rocket, taxi,
        tractor, scooter, skateboard, wheel, sled, canoe, ticket, map, suitcase`),
      medium: L(`motorcycle, ambulance, fire truck, submarine, ferry, sailboat, speedboat, tank, jeep, trolley, tram,
        parachute, cable car, rickshaw, wagon, carriage, steamship, spaceship, jet, raft, kayak, gondola,
        bulldozer, dump truck, school bus, police car, passport, compass, luggage, anchor, steering wheel,
        traffic light, road sign, gas tank, hang glider, unicycle, tricycle, yacht, caravan`),
      hard: L(`traffic jam, space station, flat tire, car wash, roller coaster, road trip, shipwreck,
        airport security, train tracks, bus driver, hitchhiker, tugboat, speed bump, level crossing,
        pirate ship`),
    },
  },
  {
    id: 'jobs', name: 'Jobs & People', words: {
      easy: L(`doctor, nurse, teacher, chef, farmer, pilot, police, firefighter, baby, king, clown, painter, singer,
        dancer, baker, cowboy, witch, wizard`),
      medium: L(`astronaut, barber, carpenter, cashier, dentist, detective, diver, electrician, engineer, gardener,
        judge, lawyer, librarian, lifeguard, mechanic, plumber, sailor, scientist, soldier, surgeon, tailor,
        waiter, bartender, butler, blacksmith, magician, mailman, miner, photographer, referee, shepherd,
        zookeeper, janitor, taxi driver, security guard, acrobat, artist, princess, prince, giant, mermaid,
        ninja, samurai, spy, monk, hairdresser, fisherman, coach, conductor`),
      hard: L(`veterinarian, journalist, archaeologist, translator, tightrope walker, snake charmer,
        circus ringmaster, lion tamer, window washer, road worker, newspaper boy, sword swallower, mime,
        weather reporter, stunt double, ballet dancer, news anchor, beekeeper, lumberjack, fortune teller,
        sleepwalker, twins, grandparent`),
    },
  },
  {
    id: 'sports', name: 'Sports & Games', words: {
      easy: L(`football, soccer, basketball, baseball, tennis, golf, swimming, running, bowling, boxing, chess,
        cards, dice, kite, swing, slide, trampoline, ski`),
      medium: L(`archery, badminton, cricket, cycling, fencing, gymnastics, hockey, judo, karate, kayaking, rugby,
        sailing, skating, snowboard, surfing, volleyball, wrestling, yoga, darts, frisbee, hopscotch,
        marbles, checkers, poker, dominoes, domino, jump rope, hula hoop, ping pong, pool table, cricket bat,
        tennis racket, goalpost, finish line, trophy cup, stopwatch, whistle, boomerang, bungee jump,
        climbing wall, trapeze, pogo stick, jigsaw, crossword, treasure hunt, leapfrog, seesaw`),
      hard: L(`skydiving, triathlon, marathon, decathlon, dodgeball, curling, croquet, pole vault, high jump,
        long jump, ski jump, hurdles, relay race, penalty kick, slam dunk, water polo, scuba diving,
        rock climbing, weightlifting, bullfighting, snorkeling, paintball`),
    },
  },
  {
    id: 'music', name: 'Music & Arts', words: {
      easy: L(`guitar, piano, drum, violin, trumpet, flute, microphone, painting, camera, movie, music note,
        headphones, paintbrush, easel, palette, clown nose, balloon animal, mask`),
      medium: L(`accordion, banjo, cello, clarinet, harp, harmonica, saxophone, tambourine, ukulele, xylophone,
        bagpipes, trombone, tuba, bugle, mandolin, tabla, cymbal, organ, orchestra, conductor baton, choir,
        concert, opera, ballet, circus, carnival, fireworks, puppet, origami, mosaic, mural, pottery,
        sculpture, poster, graffiti, photograph, cartoon, comic, magic wand, juggling, karaoke,
        theatre|theater, spotlight, stage curtain, film reel, popcorn bucket, jukebox, vinyl record, radio,
        megaphone, piano keys, drumstick, snare drum, sheet music`),
      hard: L(`stand-up comedy, street performer, puppet show, marching band, rock concert, talent show,
        ventriloquist, magic trick, sand castle, ice sculpture, paper plane, shadow puppet, flash mob,
        sing-along, opera singer, talk show, art gallery, tattoo, mime artist, one-man band, disc jockey,
        music box`),
    },
  },
  {
    id: 'tech', name: 'Tech & Gadgets', words: {
      easy: L(`phone, computer, television, robot, battery, keyboard, laptop`),
      medium: L(`calculator, binoculars, drone, joystick, printer, projector, satellite, scanner, smartwatch, speaker,
        tablet, timer, typewriter, vending machine, elevator, escalator, charger, cable, controller, console,
        telescope, microscope, antenna, remote, plug, power plug, flash drive, floppy disk, walkie-talkie,
        game console, headset`),
      hard: L(`abacus, hard drive, solar panel, wind turbine, video call, selfie stick, charging station,
        traffic camera, fax machine, satellite dish, security camera, circuit board, laser pointer,
        atm machine, metal detector`),
    },
  },
  {
    id: 'actions', name: 'Actions & Faces', words: {
      easy: L(`jump, swim, run, sleep, eat, drink, clap, wave, dance, sing, walk, sit, climb, cry, laugh, smile,
        happy, angry, scared, sleepy, surprised, hug, kiss, point, cook, read, write, crawl, spin,
        brush teeth`),
      medium: L(`sneeze, yawn, shiver, whisper, juggle, stretch, tiptoe, shrug, squint, hiccup, giggle, wink, shy,
        nervous, bored, confused, excited, tired, stumble, throw, catch, kick, dig, paint, knock,
        blow bubbles, brush hair, wash hands, tie shoes, fall down, lift weights, climb stairs, pour water`),
      hard: L(`sleepwalk, sunburn, juggle fire, hold breath, wrestle, high five, tickle`),
    },
  },
  {
    id: 'fantasy', name: 'Fantasy & History', words: {
      easy: L(`dragon, ghost, pirate, knight, sword, treasure, unicorn, fairy, alien, monster, witch hat, skeleton,
        vampire, mummy`),
      medium: L(`armour|armor, cannon, caveman, chariot, gladiator, pharaoh, scroll, throne, viking, wizard hat,
        genie, goblin, elf, centaur, zombie, werewolf, troll, ogre, castle moat, dinosaur, shield, spear,
        arrow, catapult, treasure map, treasure chest, crystal ball, cauldron, broomstick, flying carpet,
        magic carpet, ufo, astronaut helmet, time machine, pirate flag, peg leg, eye patch, ghost ship,
        haunted castle`),
      hard: L(`round table, trojan horse, ice age, stone age, wild west, space race, holy grail, bigfoot,
        abominable snowman, sleeping beauty, cinderella, glass slipper, magic mirror, poison apple,
        three wishes`),
    },
  },
  {
    id: 'body', name: 'Body & Health', words: {
      easy: L(`eye, ear, nose, mouth, hand, foot, arm, leg, finger, toe, hair, tooth, head, knee, heart, brain,
        thumb`),
      medium: L(`beard, moustache|mustache, bandage, bone, cheek, chin, elbow, freckle, lip, muscle, neck, shoulder,
        skull, stethoscope, thermometer, tongue, wheelchair, crutch, syringe, stomach, lung, spine, ribs,
        eyebrow, eyelash, fingernail, belly button, dimple, wrinkle, pill, vitamin`),
      hard: L(`broken arm, sweat, goosebumps, blood pressure, eye test, dentist chair, x-ray, runny nose,
        sore throat, sneezing fit, toothache, fever`),
    },
  },
  {
    id: 'india', name: 'India', words: {
      easy: L(`chai, samosa, elephant ride, cricket match, sari, henna, diya, rangoli, bindi, bangles, mango lassi,
        banyan tree, peacock feather, lotus, camel cart`),
      medium: L(`pressure cooker, jalebi, tuk-tuk, dosa, idli, naan, paneer, pani puri, gulab jamun, sitar, harmonium,
        dhol, mehndi, kurta, dupatta, red fort, spice box, thali, tandoor, chapati, masala chai,
        kulhad, marigold garland, bullock cart, lassi glass, ladoo, papadum, bhangra, auto rickshaw,
        mehndi cone, coconut water`),
      hard: L(`train platform, wedding procession, holi colors, diwali lights, kite flying, tea stall,
        street vendor, camel safari, houseboat, tiger safari, bazaar, kabaddi, temple bell, monsoon umbrella,
        rice paddy, tea plantation, chai wallah, firecracker`),
    },
  },
  {
    id: 'bollywood', name: 'Bollywood', words: {
      easy: [],
      medium: [],
      hard: L(`sholay, lagaan, dangal, 3 idiots, mr india, stree, pk, dhoom, hera pheri, baazigar, deewaar,
        bajrangi bhaijaan, chandni, pathaan, 12th fail`),
    },
  },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
