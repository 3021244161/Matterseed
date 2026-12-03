/* Original pixel-art specimens. Each drawing uses a 24px grid and flat, unblended pixels. */
(() => {
  'use strict';

  const cache = new Map();

  function coordinates(points) {
    return points.split(' ').map(point => point.split(',').map(Number));
  }

  function drawing(ctx) {
    function rect(color, x, y, w = 1, h = 1) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }

    function dots(color, positions) {
      for (const [x, y] of coordinates(positions)) rect(color, x, y);
    }

    function line(color, positions) {
      const path = coordinates(positions);
      for (let i = 1; i < path.length; i++) {
        let [x, y] = path[i - 1];
        const [x2, y2] = path[i];
        const dx = Math.abs(x2 - x);
        const dy = -Math.abs(y2 - y);
        const sx = x < x2 ? 1 : -1;
        const sy = y < y2 ? 1 : -1;
        let error = dx + dy;
        while (true) {
          rect(color, x, y);
          if (x === x2 && y === y2) break;
          const e = 2 * error;
          if (e >= dy) { error += dy; x += sx; }
          if (e <= dx) { error += dx; y += sy; }
        }
      }
    }

    function poly(color, positions) {
      const points = coordinates(positions);
      const ys = points.map(point => point[1]);
      for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
        const cut = [];
        for (let i = 0; i < points.length; i++) {
          const [x1, y1] = points[i];
          const [x2, y2] = points[(i + 1) % points.length];
          const scan = y + 0.5;
          if ((y1 <= scan && scan < y2) || (y2 <= scan && scan < y1)) {
            cut.push(x1 + (scan - y1) * (x2 - x1) / (y2 - y1));
          }
        }
        cut.sort((a, b) => a - b);
        for (let i = 0; i + 1 < cut.length; i += 2) {
          const x = Math.ceil(cut[i] - 0.5);
          rect(color, x, y, Math.ceil(cut[i + 1] - 0.5) - x);
        }
      }
    }
    return { rect, dots, line, poly };
  }

  function pile(p, colors, tall) {
    const [edge, base, dark, mid, light] = colors;
    const crest = tall ? 5 : 9;
    p.poly(edge, `1,18 4,15 6,15 9,${crest + 1} 13,${crest - 1} 16,${crest + 2} 17,13 20,15 23,18 22,20 17,21 6,21 1,20`);
    p.poly(base, `2,18 6,15 10,${crest + 1} 13,${crest} 16,${crest + 4} 18,15 22,18 21,19 5,20 2,19`);
    p.poly(dark, `13,${crest} 16,${crest + 3} 17,13 22,18 18,19 14,18 15,16 11,16 14,14 11,13 14,12`);
    p.line(mid, `3,18 7,16 8,14 10,${crest + 3} 12,${crest + 1}`);
    p.dots(mid, '5,18 10,14 10,17 13,18 16,15 18,17 20,18');
    p.dots(light, `9,${crest + 3} 12,${crest + 1} 7,16 10,15 12,17`);
  }

  function crystal(p, shape, shades) {
    const [edge, dark, mid, light, glint] = shades;
    const {x, y, dx, h, w} = shape;
    const tip = [x + dx, y - h];
    const left = [tip[0] - w, tip[1] + 3];
    const right = [tip[0] + w, tip[1] + 4];
    const baseLeft = [x - w, y];
    const baseRight = [x + w, y + 1];
    const ridge = [tip[0] + 1, tip[1] + 4];
    const shapeOf = (...pts) => pts.map(pt => pt.join(',')).join(' ');
    p.poly(edge, shapeOf(tip, right, baseRight, [x, y + 2], baseLeft, left));
    p.poly(mid, shapeOf([tip[0], tip[1] + 1], right, [baseRight[0] - 1, y], [x, y + 1], [baseLeft[0] + 1, y - 1], left));
    p.poly(dark, shapeOf(ridge, right, [baseRight[0] - 1, y], [x + 1, y + 1]));
    p.poly(light, shapeOf([tip[0], tip[1] + 1], ridge, left));
    p.line(light, shapeOf(left, [baseLeft[0], y - 2]));
    p.rect(glint, tip[0], tip[1] + 1);
    if (w > 2) p.rect(glint, left[0] + 1, left[1] + 1);
  }

  function drop(p, [edge, shadow, middle, bright, glint]) {
    p.poly(edge, '13,1 14,4 17,8 20,13 20,17 17,21 14,23 9,23 5,20 3,17 4,12 8,8 11,4');
    p.poly(middle, '13,3 14,6 17,10 19,14 19,17 16,20 13,22 9,21 6,19 5,16 6,12 9,9');
    p.poly(shadow, '14,6 18,11 19,14 19,17 16,20 13,22 9,21 7,19 12,20 15,18 16,15 16,12');
    p.poly(bright, '12,6 12,8 9,12 8,15 8,17 6,17 6,14 8,10');
    p.line(glint, '10,9 8,12'); p.rect(glint, 7, 14, 1, 2);
    p.rect(bright, 11, 19, 3); p.rect(bright, 16, 17);
  }

  function rock(p, [border, shade, base, lit, hi]) {
    p.poly(border, '2,14 6,8 11,5 17,5 20,8 23,15 21,19 17,21 8,21 2,18');
    p.poly(base, '3,14 7,9 11,6 16,6 20,9 22,15 20,18 16,20 9,20 3,17');
    p.poly(lit, '3,14 7,9 12,6 16,6 17,8 12,11 8,15 5,16');
    p.poly(shade, '18,9 20,10 22,15 20,18 16,20 9,20 6,18 10,16 15,16');
    p.line(hi, '7,10 10,8 12,7 15,7');
    p.line(shade, '13,11 12,13 10,14');
    p.dots(lit, '15,12 19,14 9,17 16,17');
  }

  const specimens = {
    1(p) {
      pile(p, ['#8b5639', '#e0ae5e', '#bf864b', '#f4cb7b', '#ffe5a1'], false);
      p.dots('#e0ae5e', '1,21 4,22 21,21');
    },
    2(p) { drop(p, ['#28517e', '#397bc4', '#4e9fe1', '#82caf0', '#d0f6fa']); },
    3(p) { rock(p, ['#454a5e', '#686d80', '#9296a4', '#afb3be', '#d4d5d7']); },
    4(p) {
      pile(p, ['#654633', '#a36c45', '#805338', '#c6905a', '#e5b37d'], true);
      p.rect('#885136', 6, 18, 2, 1); p.rect('#5a4033', 16, 17, 2, 2);
      p.rect('#dfab6c', 10, 11, 2); p.dots('#7d8d46', '6,14 7,14 12,5');
    },
    5(p) {
      p.poly('#63412d', '2,13 13,4 17,4 21,6 23,10 22,14 11,22 6,22 2,18');
      p.poly('#94623b', '7,12 14,5 17,5 20,7 22,10 21,13 12,20 8,19');
      p.poly('#c3965a', '6,12 14,5 17,5 18,6 9,13');
      p.line('#e2b575', '9,12 15,7'); p.line('#70482e', '12,15 19,9');
      p.line('#b7824c', '13,17 20,12');
      p.poly('#5c4030', '2,14 5,10 9,10 13,13 14,18 11,21 8,23 3,21 1,18');
      p.poly('#d2a66b', '2,15 5,12 8,11 11,13 13,16 12,19 9,21 5,21 2,18');
      p.line('#92643f', '4,16 6,14 8,14 10,16 10,18 8,19 6,18 6,16 7,16');
      p.line('#f1d191', '3,15 5,13 7,12');
    },
    6(p) {
      p.poly('#943f40', '2,16 4,11 6,13 7,8 11,4 12,1 14,4 15,9 17,12 19,8 20,11 22,15 21,19 17,22 12,23 7,22 3,20');
      p.poly('#ec7047', '3,16 5,13 7,15 8,9 12,5 13,3 14,9 17,14 19,11 21,16 19,20 16,22 9,22 5,20');
      p.poly('#ffa94d', '6,17 9,13 10,15 12,8 14,12 15,16 18,14 18,18 16,21 10,22 7,20');
      p.poly('#ffdd75', '9,18 11,16 12,13 14,17 15,16 16,19 14,21 11,21 9,20');
      p.rect('#fff3ad', 11, 19, 2, 2); p.rect('#ed7b46', 6, 5); p.rect('#ffc270', 17, 3, 1, 2);
    },
    7(p) {
      p.poly('#886044', '6,19 9,16 14,15 17,17 17,20 13,22 8,22');
      p.poly('#bd8b53', '7,19 10,17 14,16 15,18 12,21 8,21');
      p.line('#eac183', '8,19 11,17');
      p.line('#556d39', '12,18 13,13 11,9'); p.line('#acd36a', '12,16 12,12 10,10');
      p.poly('#537945', '11,11 7,12 3,10 2,6 6,6 10,7 12,10');
      p.poly('#92be60', '3,6 7,7 10,8 11,10 7,10 4,9');
      p.line('#c8db7f', '4,7 7,8');
      p.poly('#517845', '11,12 12,7 16,4 22,3 21,8 17,11');
      p.poly('#9bc763', '12,10 14,7 17,5 21,4 19,8 16,9');
      p.line('#d3e88a', '15,7 19,5');
    },
    8(p) {
      p.poly('#46644a', '2,20 1,11 6,15 4,6 10,12 11,3 14,8 14,14 18,6 21,5 18,15 23,10 21,18 19,21 5,22');
      p.poly('#66974e', '3,20 2,13 7,18 5,8 10,13 12,19 12,5 14,9 13,18 17,11 20,7 17,18 22,12 20,18 17,21 6,21');
      p.line('#a6c96c', '5,8 7,11 9,16'); p.line('#b8d779', '12,5 12,12');
      p.line('#93bc61', '15,17 17,12 19,9'); p.line('#456f41', '5,20 10,20 13,18');
    },
    9(p) {
      rock(p, ['#57414c', '#6a4147', '#925041', '#b45d42', '#ee8654']);
      p.line('#dc5738','7,8 10,10 12,10 13,13 17,14 18,17 21,17');
      p.line('#ffa946','7,8 10,10 12,10 13,13 16,14');
      p.line('#fcd577','8,9 10,10');
      p.line('#ff9741','13,13 10,14 8,17 5,18'); p.line('#da5839','18,9 17,11 17,13');
      p.dots('#ffb450','6,7 11,3 17,4 4,16');
    },
    10(p) {
      const c=['#476d9b','#659bc6','#91cde5','#c6edf2','#f0fdff'];
      crystal(p,{x:8,y:20,dx:-4,h:12,w:3},c); crystal(p,{x:12,y:18,dx:2,h:16,w:4},c);
      crystal(p,{x:15,y:21,dx:4,h:10,w:3},c);
      p.rect('#e1fbfb', 7, 12); p.rect('#b6e6f2', 19, 3);
    },
    11(p) {
      drop(p, ['#44394f','#493d63','#6f6580','#aca4b5','#ddd0d5']);
      p.line('#abb580','9,18 11,19 13,19'); p.rect('#ad7a92',14,18,2);
    },
    12(p) {
      p.poly('#7a94a3','3,19 3,16 6,14 7,12 7,10 9,8 9,11 11,13 10,16 7,18 7,20');
      p.poly('#b0c6cc','4,18 5,15 8,13 8,10 10,13 9,15 6,18');
      p.poly('#a7b8c2','10,20 11,16 14,13 13,10 11,8 11,5 15,2 14,6 17,10 17,13 15,16');
      p.line('#e0e5dc','12,7 12,5 14,3'); p.line('#d3dedc','14,10 15,12 14,14');
      p.poly('#8b9fae','16,21 16,18 19,15 19,13 18,10 20,8 20,11 22,13 22,16 19,18');
      p.line('#c4d5d8','19,16 20,15 20,13');
    },
    13(p) {
      pile(p, ['#6f8190','#cad2d3','#98a8b4','#e1e3db','#fbf8e7'], false);
      p.rect('#f4efe5',9,10,3,2); p.rect('#afbdc2',14,13,2,2);
      p.rect('#d3dcdd',3,11,2,2); p.rect('#e8e8df',15,7,2,2);
    },
    14(p) {
      const c=['#55437b','#7750a8','#a078d4','#cfaaed','#ebd5ff'];
      crystal(p,{x:8,y:19,dx:-4,h:13,w:3},c); crystal(p,{x:12,y:19,dx:1,h:18,w:4},c);
      crystal(p,{x:16,y:20,dx:4,h:12,w:3},c); crystal(p,{x:9,y:21,dx:-1,h:8,w:2},c);
      p.dots('#d8b5fb','4,3 21,5');
    },
    15(p) {
      p.poly('#64483d','1,17 4,14 7,14 9,11 13,10 17,12 17,14 21,15 23,18 21,20 15,20 13,21 5,21 1,19');
      p.poly('#90694c','2,17 5,15 8,15 10,12 13,11 16,12 17,15 20,16 22,18 19,19 15,19 12,20 5,20 2,19');
      p.line('#bfa181','5,16 7,16 10,14'); p.line('#c2aa86','10,13 12,12 14,12');
      p.line('#705441','7,19 10,18 13,18 14,16'); p.rect('#a7957d',16,16,3);
    },
    16(p) {
      pile(p, ['#58545e','#91909a','#73717e','#b4aeb0','#ded3c8'],false);
      p.dots('#a79c98','6,7 16,5 19,10 3,12'); p.rect('#676471',11,17,3);
    },
    17(p) {
      const arms = ['12,2 12,21','4,7 20,17','4,17 20,7','9,4 12,7 15,4','9,20 12,17 15,20','4,11 7,9 7,6','17,6 17,9 21,11','4,13 7,15 7,18','17,18 17,15 21,13'];
      for (const arm of arms) p.line('#79acc6',coordinates(arm).map(([x,y]) => [x,y+1].join(',')).join(' '));
      for (const arm of arms) p.line('#d5eff2',arm);
      p.rect('#f4ffff',11,11,3,3); p.dots('#91c4db','2,4 21,2 3,21');
    },
    18(p) {
      rock(p,['#444b3c','#666452','#807961','#9e926e','#b8ab7f']);
      p.poly('#537445','2,14 5,10 8,9 9,6 12,6 13,4 17,5 18,7 21,8 22,12 20,14 17,13 16,16 13,15 13,12 10,14 8,13 5,16');
      p.poly('#82a64d','3,13 6,10 10,9 10,7 14,6 15,5 18,7 20,9 19,11 17,11 16,14 14,13 14,11 11,12 9,11 6,14');
      p.line('#b4ce69','6,11 9,10'); p.line('#c0d779','11,8 13,7 15,7');
      p.dots('#b1c665','8,12 17,9 18,8 4,14 13,10');
    },
    19(p) {
      p.poly('#689c9a','4,8 17,3 20,5 20,18 8,23 4,20');
      p.poly('#9acac0','5,9 17,4 19,5 8,10'); p.poly('#659f9e','5,9 8,10 8,21 5,19');
      p.poly('#a5d8cc','8,10 19,6 19,17 8,22');
      p.poly('#d9f3df','9,13 15,8 17,7 9,16');
      p.poly('#cceadf','12,18 18,12 18,14 13,19');
      p.line('#e0f8e7','6,8 16,4');
    },
    20(p) {
      p.poly('#605d72','5,21 4,18 6,15 9,14 8,12 8,10 5,9 4,6 5,3 9,2 12,4 15,3 18,5 19,8 16,11 15,12 18,12 20,14 19,17 15,19 13,21');
      p.poly('#898799','5,7 6,4 9,3 12,5 15,4 17,6 17,8 14,10 13,13 16,13 17,15 14,17 10,18 8,20 5,20 6,17 10,15 11,12 9,10 9,8');
      p.line('#b3afbb','6,5 8,4 10,5'); p.line('#a39eac','14,6 15,6'); p.rect('#aaa5b0',7,17,2);
    },
    21(p) {
      p.poly('#523b3c','3,16 6,12 10,12 13,9 18,10 22,15 21,19 17,21 6,21 3,19');
      p.poly('#a8543e','4,16 7,13 11,13 14,10 18,11 21,15 20,18 16,20 6,20 4,18');
      p.poly('#eb7f43','5,16 8,14 11,14 10,16 8,18 5,18');
      p.poly('#ffad53','12,14 14,12 17,12 18,14 15,15 13,17 10,17');
      p.line('#774242','8,19 10,17 13,18 16,16 19,16');
      p.dots('#ffcb6b','7,15 14,13 18,7 9,9 12,5'); p.rect('#de6b40',6,7,1,2);
    },
    22(p) {
      rock(p,['#824e49','#aa665a','#c9816d','#e4a18a','#f6bda0']);
      p.line('#a06760','4,17 9,18 12,17 15,17'); p.line('#e8ad92','11,14 13,13');
    },
    23(p) {
      p.poly('#3c394e','2,18 5,11 10,8 13,3 16,2 18,6 18,10 20,12 22,17 19,21 8,22');
      p.poly('#655976','4,17 6,12 11,9 14,4 16,3 17,7 17,11 20,13 21,17 18,20 9,21');
      p.poly('#484759','6,17 12,13 16,5 16,12 14,18 9,21 5,19');
      p.poly('#8a7999','6,12 11,9 15,4 12,11 7,15');
      p.poly('#827393','15,18 19,13 20,16 18,18');
      p.line('#b0a3ba','12,8 15,4'); p.line('#a29bb3','5,15 8,12');
    },
    24(p) {
      p.poly('#4e6375','1,14 12,6 19,6 23,10 22,16 11,23 2,20');
      p.poly('#98b0bc','2,14 13,7 18,7 22,10 11,18');
      p.poly('#b6c8c9','2,14 13,7 18,7 19,8 8,16');
      p.poly('#8298a7','2,15 11,18 11,22 3,19');
      p.poly('#657c8e','11,18 22,11 21,16 11,22');
      p.line('#e0e7de','4,14 13,8'); p.line('#b3c7cd','12,18 21,12');
    }
  };

  function ingot(p, colors) {
    const [edge, shadow, side, top, glint] = colors;
    p.poly(edge,'1,15 12,7 18,6 22,9 23,13 22,17 11,22 2,20');
    p.poly(top,'2,15 13,8 18,7 21,10 11,17');
    p.poly(side,'2,15 11,17 11,21 3,19');
    p.poly(shadow,'11,17 21,10 22,15 11,21');
    p.line(glint,'4,14 13,8 17,8'); p.rect(side,13,17,2);
  }

  function cloud(p, colors) {
    const [edge, base, face, glow] = colors;
    p.poly(edge,'1,14 3,11 5,11 5,8 8,6 10,6 11,4 15,4 18,7 19,10 21,10 23,12 23,16 20,18 4,18 1,16');
    p.poly(base,'2,14 4,12 6,12 6,9 9,7 11,7 12,5 15,5 17,7 18,11 21,11 22,13 22,15 20,17 4,17 2,16');
    p.poly(face,'2,14 5,12 7,12 7,9 10,8 12,8 12,6 15,6 17,8 17,10 15,12 15,14 11,15 8,14 6,16 3,16');
    p.line(glow,'8,10 10,8'); p.line(glow,'12,7 13,6 15,6');
  }

  function smallStone(p,x,y,w,colors) {
    const [edge,base,lit] = colors;
    p.poly(edge,`${x},${y+1} ${x+1},${y-1} ${x+w-2},${y-3} ${x+w},${y-1} ${x+w},${y+1} ${x+2},${y+3}`);
    p.poly(base,`${x+1},${y+1} ${x+2},${y-1} ${x+w-2},${y-2} ${x+w-1},${y} ${x+3},${y+2}`);
    p.rect(lit,x+2,y-1,Math.max(1,w-4));
  }

  function leaf(p,x,y,colors) {
    const [dark,base,lit] = colors;
    p.poly(dark,`${x},${y+12} ${x+1},${y+7} ${x+4},${y+4} ${x+13},${y} ${x+14},${y+3} ${x+12},${y+9} ${x+7},${y+13} ${x+3},${y+14}`);
    p.poly(base,`${x+2},${y+11} ${x+2},${y+8} ${x+5},${y+5} ${x+12},${y+2} ${x+12},${y+6} ${x+9},${y+10} ${x+5},${y+12}`);
    p.line(lit,`${x+2},${y+12} ${x+7},${y+8} ${x+11},${y+4}`);
  }

  Object.assign(specimens,{
    25(p) {
      const a=['#5a5860','#949095','#c0b6aa'], b=['#736456','#a18e7e','#c7b59b'];
      smallStone(p,7,11,8,a); smallStone(p,13,13,7,b); smallStone(p,2,16,8,b);
      smallStone(p,8,18,7,a); smallStone(p,16,18,6,a); p.dots('#a0907e','2,20 17,21');
    },
    26(p) {
      pile(p,['#82808a','#d9cfca','#aca7ad','#e7ddd2','#fff3e3'],false);
      p.line('#eeeadc','5,9 8,7'); p.line('#a59ca2','5,10 8,8'); p.dots('#c6bec0','18,8 3,19 20,13');
    },
    27(p) {
      rock(p,['#885c49','#b77959','#cd9b70','#e4b68b','#f4cca2']);
      p.line('#a77558','4,15 8,15 10,13 14,13 17,11 19,11');
      p.line('#d5a17c','8,18 12,16 16,16 20,14'); p.dots('#f9d2a2','10,10 13,8');
    },
    28(p) {
      rock(p,['#7a766c','#99968c','#bcb9a7','#d7d1b8','#f1e5c9']);
      p.line('#a5a290','14,10 16,10 17,12 16,14 14,14 13,13 13,12 15,12');
    },
    29(p) {
      rock(p,['#48444d','#494652','#5a5663','#7d7685','#a49ca6']);
      p.line('#47424e','7,14 11,12 14,13 16,11'); p.line('#857a86','6,17 8,16'); p.rect('#938a99',18,11);
    },
    30(p) {
      p.poly('#444449','2,15 11,6 17,5 22,9 22,14 12,21 6,22 2,20');
      p.poly('#5b5660','3,15 12,7 17,6 21,9 21,13 12,20 6,21 3,19');
      p.poly('#77747d','3,15 12,7 16,7 10,13 6,16');
      p.line('#3e3e48','10,16 18,10'); p.line('#93878b','6,14 13,8'); p.line('#7d747e','13,17 19,13');
      p.rect('#b47861',3,18); p.rect('#a46e59',5,19);
    },
    31(p) {
      pile(p,['#6e3f38','#be6949','#95513c','#e18052','#f8aa66'],true);
      p.dots('#874739','7,15 11,12 18,17 14,15'); p.dots('#cf8460','3,20 21,21 18,8');
    },
    32(p) { ingot(p,['#805447','#915744','#b16f51','#db9468','#ffd1a1']); },
    33(p) { ingot(p,['#4e5461','#68707d','#8a93a0','#aeb6bd','#e6e5dc']); },
    34(p) {
      drop(p,['#924838','#d6633e','#f7984f','#ffc96c','#ffefac']);
      p.dots('#f7ac63','5,6 19,4 2,16'); p.rect('#d67e53',18,6);
    },
    35(p) {
      drop(p,['#4d7b95','#598eaa','#78b7ca','#a3dbdf','#dbf3ec']);
      p.rect('#d5e9de',10,17,2,2); p.rect('#eaf4e8',15,13,2); p.rect('#c8e5df',13,15);
    },
    36(p) {
      drop(p,['#427b80','#42958f','#64bdb0','#94d8c2','#e8efce']);
      p.line('#e7f3ce','15,12 15,16'); p.line('#def2ca','13,14 17,14');
    },
    37(p) {
      pile(p,['#574334','#825b3e','#644835','#aa8054','#d39e64'],true);
      p.line('#779851','6,12 8,13 9,15'); p.rect('#9cae60',5,12,2);
      p.line('#83a554','12,7 14,5 16,5'); p.rect('#b6bc6b',15,4);
      p.dots('#94775a','8,18 13,18 17,17');
    },
    38(p) {
      p.line('#517449','11,22 12,12'); p.line('#8ab366','10,21 11,14');
      p.poly('#5c944e','11,18 15,14 19,14 17,17 13,19'); p.line('#aece72','14,17 17,15');
      p.poly('#83a95c','11,17 6,15 4,12 7,12 11,14');
      const petals=[[8,4],[12,2],[15,4],[16,7],[13,10],[9,10],[6,7]];
      for (const [x,y] of petals) { p.rect('#a85a73',x,y,4,4); p.rect('#e493a0',x,y,3,3); p.rect('#ffc4ba',x,y); }
      p.rect('#d59849',10,6,5,5); p.rect('#ffd477',10,6,4,4); p.rect('#fff1a6',11,6,2);
    },
    39(p) {
      p.poly('#457c63','2,19 4,15 8,14 9,10 14,8 18,9 21,12 20,16 16,18 12,17 9,20 4,21');
      p.poly('#71a977','4,18 6,15 10,15 11,11 15,10 19,11 19,14 17,15 13,15 9,18 8,19');
      p.line('#a4cc8a','5,17 8,16'); p.line('#b8d793','12,12 15,11 17,11');
      p.rect('#82b48c',5,10,2,2); p.rect('#97c394',18,6,2,2);
    },
    40(p) {
      leaf(p,4,4,['#88603e','#c4874d','#ebaf66']);
      p.line('#855838','3,21 7,16'); p.line('#9e683e','9,15 10,11'); p.line('#9d683e','11,13 14,13');
    },
    41(p) {
      pile(p,['#594638','#8b6a45','#6d533c','#aa8551','#cda466'],true);
      p.line('#b79557','6,15 9,17 12,17'); p.line('#798350','10,11 13,11 16,9');
      p.rect('#bbab66',16,9,2); p.dots('#d1b26d','8,18 11,14 5,16');
    },
    42(p) {
      p.poly('#886a73','10,20 10,11 13,9 15,12 14,19 16,21 13,22 9,22');
      p.poly('#c9aba8','11,20 11,12 14,11 13,19 14,21 11,21');
      p.poly('#88677f','3,12 5,8 9,5 14,4 17,5 21,10 22,13 17,15 7,15');
      p.poly('#b788ae','4,11 7,8 10,6 15,5 18,7 20,10 21,12 17,13 7,13');
      p.rect('#edc8ce',8,8,3,2); p.rect('#d8abc4',15,7,2,2); p.rect('#efd1ca',16,11,2);
      p.dots('#d6aabd','3,17 18,18 21,15');
    },
    43(p) {
      const paths=['3,20 8,16 10,12 14,9 17,5 20,3','6,17 4,14 3,11','9,14 8,10 5,7','10,12 15,14 19,12 22,13','13,10 13,6 10,3','15,8 19,9 22,7','5,19 10,19 13,17 16,18','8,10 9,7','19,12 19,10'];
      for (const path of paths) p.line('#a999aa',path);
      p.line('#ebd6d4','5,18 8,16 10,12 14,9'); p.line('#d9cad2','13,10 13,6');
      p.dots('#f4e7db','3,11 5,7 20,3 22,7 16,18 13,17 18,13');
    },
    44(p) {
      rock(p,['#544c41','#625441','#76634a','#958064','#ad9974']);
      p.line('#a49465','5,13 8,12 12,12 16,10'); p.line('#897454','7,16 11,15 15,15 18,13');
      p.dots('#74834e','8,9 9,8 15,6 17,8');
    },
    45(p) {
      drop(p,['#ab894a','#cead62','#e4c87f','#f3dfa3','#fff4cf']);
      p.rect('#dcc787',3,20,2); p.dots('#edd99a','19,19 18,21');
    },
    46(p) {
      const cells=[[5,9],[12,8],[3,15],[10,14],[15,13]];
      for(const [x,y] of cells) {
        p.poly('#b58a43',`${x},${y+1} ${x+2},${y-2} ${x+6},${y-2} ${x+8},${y+1} ${x+6},${y+5} ${x+2},${y+5}`);
        p.rect('#eac775',x+2,y-1,4,5); p.rect('#eac775',x+1,y+1,6,2);
        p.rect('#ffe4a1',x+2,y-1,4); p.rect('#d4ad5d',x+3,y+1,2,2);
      }
    },
    47(p) { cloud(p,['#7b91ab','#a3b5c9','#d2dce2','#eff3eb']); },
    48(p) {
      cloud(p,['#59657b','#707e96','#8997aa','#aababf']);
      p.line('#72b4d2','6,19 5,21'); p.line('#91cce0','12,19 11,22'); p.line('#72b4d2','18,19 17,21');
    },
    49(p) {
      const dust=[[4,16],[7,13],[10,16],[14,9],[11,7],[18,10],[17,5],[4,9],[18,16],[8,19],[12,12],[19,3]];
      for (let i=0;i<dust.length;i++) {
        const [x,y]=dust[i]; p.rect('#a79d69',x,y,i%3===0?3:2,2);
        p.rect(i%2?'#ded09a':'#d5bd89',x,y);
      }
      p.dots('#a79879','2,19 16,2 21,8 15,17');
    },
    50(p) {
      p.poly('#8d6966','3,11 13,5 20,6 22,10 17,16 11,20 5,19');
      p.poly('#be9182','4,11 13,6 19,7 21,10 16,15 10,18 6,18');
      p.poly('#e1baa1','4,11 13,6 19,7 19,9 10,15');
      p.line('#f4dac0','6,11 13,7 17,7'); p.line('#aa8075','10,16 14,14 19,10');
    },
    51(p) {
      rock(p,['#797471','#978f8c','#b3aba5','#cec6ba','#e3ddd0']);
      for(const [x,y] of [[9,11],[14,8],[7,16],[13,15],[18,13],[16,17]]) {
        p.rect('#918a87',x,y,2,2); p.rect('#d0c7bc',x,y+2);
      }
    },
    52(p) {
      rock(p,['#434950','#565e65','#6c747b','#8a9193','#b1b3ad']);
      p.line('#505962','8,16 11,13 15,13 18,10'); p.line('#8c9493','10,17 13,15');
      p.dots('#a4a69e','9,11 15,8 18,14');
    }
  });

  function terrarium(p) {
    p.poly('#69518c','2,8 13,2 16,2 26,8 26,21 15,27 12,27 2,21');
    p.poly('#c8a5f2','3,8 14,3 25,8 14,14');
    p.poly('#a47cd8','3,9 14,14 14,25 3,20');
    p.poly('#8666b7','14,14 25,9 25,20 14,26');
    p.poly('#70558f','5,12 13,16 13,22 5,18');
    p.poly('#584773','16,16 23,12 23,18 16,22');
    p.poly('#a77bc9','5,16 9,17 12,19 13,19 13,22 5,18');
    p.poly('#a476bf','16,19 19,18 20,16 22,16 23,15 23,18 16,22');
    p.line('#e1c1fc','4,9 13,13'); p.line('#ebd0fc','14,15 14,23');
    p.rect('#d7abea',7,14); p.rect('#af94d4',20,15);
    p.poly('#8c6dae','8,7 10,5 15,5 19,7 18,9 14,10 10,9');
    p.poly('#e0b9ef','11,6 15,4 19,6 16,7 13,7');
    p.line('#775795','13,8 15,7 18,6');
  }

  // Some families share a silhouette (e.g. ceramic tiles). Preserve every hand-drawn
  // shading plane when assigning a specimen palette, including the darkest outline.
  function recolor(p, shades, sourceId) {
    const saved = [];
    const recorder = {};
    for (const method of Object.keys(p)) {
      recorder[method] = (color,...args) => saved.push([method,color,args]);
    }
    specimens[sourceId](recorder);
    const luminance = hex => {
      const value = parseInt(hex.slice(1),16);
      return (value >>> 16)*.30 + ((value >>> 8)&255)*.59 + (value&255)*.11;
    };
    const values = [...new Set(saved.map(entry => entry[1]))].sort((a,b)=>luminance(a)-luminance(b));
    const mapping = new Map(values.map((color,i)=>[color,shades[Math.round(i*4/(values.length-1))]]));
    for (const [method,color,args] of saved) p[method](mapping.get(color),...args);
  }

  function mix(color, target, bias) {
    const rgb = parseInt(color,16);
    const channels = [rgb>>>16,(rgb>>>8)&255,rgb&255];
    return '#' + channels.map(value => Math.round(value*(1-bias)+target*bias).toString(16).padStart(2,'0')).join('');
  }

  function specimenArt(p, entry) {
    const [body,shadow,light,rim] = entry.swatches;
    const variation = (entry.id%11)/128;
    const outline=mix(shadow,15,.18), dark='#'+shadow, base=mix(body,220,variation);
    const bright='#'+light, glint='#'+rim;
    const shades=[outline,dark,base,bright,glint];
    const reference={drop:2,ink:11,prism:14,geode:23,freckled:51,sprout:7,spores:49,
      wisp:12,flower:38,cap:42,puddle:15,star:17,pebbles:25,pane:19,patch:18,
      bark:5,flakes:30,tile:50};
    if (reference[entry.shape]) {
      recolor(p,shades,reference[entry.shape]);
      if (entry.shape==='freckled') p.dots(glint,'6,13 12,10 18,13');
      if (entry.id===86) {
        p.rect(glint,5,12,2);p.rect(bright,18,7,2,2);
        p.dots(bright,'4,18 12,16 16,12 10,10 21,17');
      }
      if (entry.shape==='geode') {
        crystal(p,{x:15,y:18,dx:0,h:9,w:2},shades);
        p.line(bright,'8,18 10,17'); p.rect(glint,18,13);
      }
      if (entry.shape==='patch') p.dots(glint,entry.id%2?'5,11 10,8 14,11 18,8':'7,11 12,7 16,10 19,11');
      return;
    }
    switch(entry.shape) {
      case 'grains': case 'powder': case 'bank': {
        const tall=entry.shape==='powder' && entry.id%2===0;
        pile(p,shades,tall);
        if(entry.shape==='grains') {
          p.rect(bright,4,19,2); p.rect(base,20,21,2); p.rect(glint,16,12);
          p.dots(dark,'6,16 9,18 15,16');
        } else if (entry.shape==='bank') {
          p.line(dark,'4,17 9,17 14,14 17,14'); p.line(bright,'7,18 12,17 16,15');
        } else p.dots(bright,'2,20 5,12 16,9 21,19');
        break;
      }
      case 'agate': case 'rhomboid': case 'cubic': {
        if (entry.shape==='agate') {
          rock(p,shades);
          p.line(dark,'5,14 8,10 12,8 16,8 19,11 19,15 16,17 10,18 7,17 5,14');
          p.line(glint,'7,14 9,11 13,9 16,10 17,12 16,15 12,16 9,16 7,14');
          p.line(base,'10,13 12,11 15,11 15,13 13,14 11,14');
        } else {
          p.poly(outline,'2,10 11,4 17,4 22,9 21,17 13,22 6,21 2,17');
          p.poly(base,'3,10 12,5 17,5 21,9 20,16 12,21 7,20 3,16');
          p.poly(bright,'3,10 12,5 16,5 17,8 10,13');
          p.poly(dark,'10,13 21,9 20,16 12,21 9,20');
          p.line(glint,'5,10 12,6 15,6');
          if (entry.shape==='cubic') {p.line(bright,'11,13 11,18');p.line(bright,'16,11 16,17');}
          else p.line(bright,'12,16 17,12');
        }
        break;
      }
      case 'icicle': {
        for (const [x,y,end] of [[3,6,16],[8,4,22],[14,4,17],[17,5,14]]) {
          p.poly(dark,`${x},${y} ${x+6},${y} ${x+5},${y+5} ${x+2},${end} ${x+1},${y+5}`);
          p.line(bright,`${x+1},${y+1} ${x+2},${end-3}`);p.rect(glint,x+1,y+1);
        }
        p.rect(bright,5,4,13,3);p.rect(glint,6,4,6);break;
      }
      case 'veined': case 'strata': case 'porous': case 'seam': {
        rock(p,shades);
        if (entry.shape==='veined') {
          p.line(glint,'4,15 8,14 10,11 14,11 17,8');p.line(bright,'8,14 12,16 15,16');
        } else if (entry.shape==='strata') {
          for(const [x,y] of [[5,13],[5,16],[8,18]]) {
            p.line(dark,`${x},${y} ${x+4},${y} ${x+9},${y-3} ${x+12},${y-3}`);
          }
          p.line(bright,'6,15 10,15 14,12');
        } else if (entry.shape==='porous') {
          for(const [x,y] of [[6,13],[11,10],[16,8],[15,14],[9,17],[19,14]]) {
            p.rect(dark,x,y,2,2);p.rect(bright,x,y+2,2);
          }
        } else {
          p.line(glint,'4,15 8,14 10,11 14,12 18,8');p.line(bright,'9,14 12,14 16,11');
          p.rect(glint,15,15,2);
        }break;
      }
      case 'drip':
        drop(p,shades);p.rect(bright,3,20,3);p.rect(base,18,20,3);p.rect(dark,4,21,4);break;
      case 'nut': case 'grain': {
        if (entry.shape==='grain') {
          leaf(p,3,5,[dark,base,bright]);p.line(glint,'5,16 10,11 14,9');
          p.line(dark,'14,9 16,6'); break;
        }
        p.poly(outline,'5,11 7,7 13,5 18,8 19,12 17,17 12,21 8,22 6,19 4,16');
        p.poly(base,'6,12 8,8 13,6 17,8 18,12 16,16 12,20 9,21 7,18 5,16');
        p.line(bright,'7,15 8,12 10,10');p.line(dark,'10,20 13,16 15,12');
        p.poly(dark,'4,11 6,7 12,4 17,6 20,8 18,12 13,10 9,11 6,13');
        p.line(bright,'6,9 10,6 13,6');p.line(dark,'12,5 13,2');break;
      }
      case 'cone': {
        p.poly(outline,'4,17 6,12 9,9 11,4 15,2 16,7 19,9 20,15 16,20 9,22 5,20');
        p.poly(base,'5,17 7,12 10,9 12,5 14,4 15,8 18,10 19,15 15,19 9,21 6,19');
        for (const [x,y] of [[10,9],[7,13],[12,13],[6,17],[11,17],[15,10]]) {
          p.line(dark,`${x},${y} ${x+2},${y+1} ${x+3},${y}`);p.rect(bright,x,y-1,2);
        }break;
      }
      case 'fern': case 'sprig': case 'catkin': case 'bud': case 'reed': case 'stem': {
        p.line(dark,'5,22 8,18 11,13 14,8 17,3');p.line(bright,'6,21 10,15 14,9 17,4');
        if (entry.shape==='fern' || entry.shape==='sprig') {
          for(const [x,y,len] of [[8,18,5],[10,15,5],[12,12,4],[14,9,3],[16,6,2]]) {
            p.line(base,`${x},${y} ${x-len},${y-3} ${x-len},${y-5}`);
            p.line(bright,`${x},${y} ${x+len},${y-1} ${x+len+1},${y-3}`);
            if(entry.shape==='fern') p.rect(base,x-len+1,y-3,2,2);
          }
        } else if(entry.shape==='bud') {
          leaf(p,5,3,[dark,base,bright]);p.line(glint,'12,9 15,7 17,6');
        } else if(entry.shape==='catkin') {
          p.poly(dark,'11,11 12,7 16,2 19,2 20,5 17,10 14,13');
          p.line(bright,'13,9 16,5 18,4');p.rect(glint,16,4);
        } else if(entry.shape==='reed') {
          p.line(base,'6,21 5,12 6,5');p.line(base,'9,20 15,19 20,12');p.line(bright,'6,15 6,7');
          p.line(dark,'10,16 17,14 20,10');
        } else {
          p.line(base,'7,22 10,18 13,13 16,8 18,4');
          p.line(base,'8,22 11,18 14,13 17,8 19,4');
          p.line(bright,'8,20 12,15 16,9');
          p.line(glint,'7,18 10,19');p.line(glint,'11,12 14,13');p.line(glint,'15,6 18,7');
        } break;
      }
      case 'lily':
        p.poly(dark,'1,14 4,10 11,7 18,7 22,10 23,14 19,18 12,20 5,19 2,17 11,13');
        p.poly(base,'2,14 5,11 11,8 18,8 21,10 22,13 18,17 11,19 5,18 4,17 13,12');
        p.line(bright,'5,12 10,10 16,9');p.line(bright,'12,13 18,13');p.line(dark,'12,13 16,16');break;
      case 'ribbon':
        for(const [x,y] of [[2,8],[8,4],[14,7]]) {
          p.poly(dark,`${x+2},21 ${x},15 ${x+3},11 ${x+1},${y} ${x+4},${y-2} ${x+6},10 ${x+4},15 ${x+6},20`);
          p.line(base,`${x+4},20 ${x+3},15 ${x+5},11 ${x+4},${y}`);
          p.line(bright,`${x+3},19 ${x+2},15 ${x+4},11 ${x+3},${y}`);
          p.rect(glint,x+3,y+1);
        } break;
      case 'shelf': case 'shell': {
        p.poly(dark,'3,16 3,12 6,8 13,5 18,5 21,9 21,14 16,18 10,20 5,20');
        p.poly(base,'4,16 4,12 7,9 13,6 17,6 20,9 20,13 16,17 9,19 5,18');
        for (const [x,y] of [[5,12],[9,9],[13,7],[17,8],[19,11]]) {
          p.line(bright,`7,17 ${x},${y}`);
        }
        p.line(glint,'6,12 9,9 13,7');break;
      }
      case 'strand':
        for (const [x,y] of [[3,18],[5,20],[7,21],[2,15]]) {
          p.line(dark,`${x},${y} ${x+4},${y-1} ${x+9},${y-7} ${x+13},${y-8} ${x+15},${y-13}`);
          p.line(bright,`${x},${y-1} ${x+4},${y-2} ${x+8},${y-6}`);
        }p.line(glint,'10,12 13,15');
        if (entry.id===167) {p.line(base,'4,21 8,21 11,18');p.line(dark,'13,11 15,13');}
        break;
      case 'sheet': case 'woven': {
        p.poly(dark,'2,9 15,4 22,7 21,17 9,22 3,19');
        p.poly(base,'3,9 15,5 21,7 20,16 9,21 4,18');
        p.poly(bright,'3,9 15,5 21,7 9,12');
        p.line(glint,'5,9 15,6');p.line(dark,'5,16 10,18 19,14');
        if(entry.shape==='woven') {
          p.line(bright,'6,13 10,14 19,11');p.line(bright,'6,17 10,19 19,15');
          p.line(dark,'10,12 11,17');p.line(dark,'14,10 15,15');
        }else p.line(glint,'16,6 19,7 17,9');break;
      }
      case 'boll':
        cloud(p,shades); p.poly(dark,'5,17 7,17 11,19 13,16 16,17 18,15 17,18 12,21 8,20');
        p.line(bright,'10,19 12,20 13,22'); break;
      case 'spool':
        p.poly(dark,'5,6 9,3 17,4 19,6 16,9 16,17 19,18 18,20 13,22 5,20 3,18 6,16 7,9');
        p.poly(base,'6,7 9,5 16,5 17,6 15,8 15,17 17,18 12,20 6,19 6,17 8,16 8,9');
        for(const y of [9,12,15])p.line(bright,`8,${y} 11,${y+1} 15,${y-1}`);
        p.rect(glint,9,5,5);break;
      case 'brick':
        ingot(p,shades);p.line(dark,'4,15 9,12 14,13 18,10');p.line(dark,'15,16 16,19');
        p.line(glint,'7,12 12,9');break;
      case 'spark':
        for(const [x,y,r] of [[7,14,3],[15,8,4],[18,17,2],[5,6,1]]) {
          p.rect(base,x-r,y,r*2+1);p.rect(bright,x,y-r,1,r*2+1);p.rect(glint,x,y);
          if(r>2)p.rect(bright,x-1,y-1,3,3);p.rect(glint,x,y);
        }break;
      default: throw new Error('未知图标轮廓 '+entry.shape);
    }
  }

  function image(key, size, draw) {
    if (cache.has(key)) return cache.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    draw(drawing(canvas.getContext('2d')));
    const url = canvas.toDataURL('image/png');
    cache.set(key, url);
    return url;
  }

  window.MatterArt = Object.freeze({
    sprite(id) {
      const entry=window.MatterCatalog?.materials[id-53];
      const draw = Object.hasOwn(specimens, id) ? specimens[id]
        : entry && entry.id===Number(id) ? p=>specimenArt(p,entry) : ()=>{};
      return image('element-' + id, 24, draw);
    },
    logo() { return image('terrarium', 28, terrarium); }
  });
})();
