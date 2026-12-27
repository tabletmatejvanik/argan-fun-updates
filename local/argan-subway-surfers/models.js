(function () {
  'use strict';

  const TRAIN_HEIGHT = 3.1;
  const TRAIN_RAMP_LEN = 6.5;

  function makeLimbSegment(rTop, rBot, len, mat) {
    const grp = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 12), mat);
    cyl.castShadow = true;
    grp.add(cyl);

    const topCap = new THREE.Mesh(new THREE.SphereGeometry(rTop, 10, 8), mat);
    topCap.position.y = len * 0.5;
    topCap.castShadow = true;
    grp.add(topCap);

    const botCap = new THREE.Mesh(new THREE.SphereGeometry(rBot, 10, 8), mat);
    botCap.position.y = -len * 0.5;
    botCap.castShadow = true;
    grp.add(botCap);
    return grp;
  }

  function makeRoundedRectShape(w, h, r) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const rr = Math.min(r, hw, hh);
    const s = new THREE.Shape();
    s.moveTo(-hw + rr, -hh);
    s.lineTo(hw - rr, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + rr);
    s.lineTo(hw, hh - rr);
    s.quadraticCurveTo(hw, hh, hw - rr, hh);
    s.lineTo(-hw + rr, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - rr);
    s.lineTo(-hw, -hh + rr);
    s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
    return s;
  }

  function createFactory(TEX) {
    // Shared Geometries reused across entities & chunks
    const GEO_COIN_DISC = new THREE.CylinderGeometry(0.41, 0.41, 0.08, 18);
    GEO_COIN_DISC.rotateX(Math.PI / 2);
    const GEO_COIN_RIM = new THREE.TorusGeometry(0.40, 0.055, 8, 22);

    const MAT_CHROME = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.18 });
    const MAT_WHITE = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const MAT_BLACK = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
    const MAT_RUBBER = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 });
    const MAT_HEADLIGHT = new THREE.MeshStandardMaterial({ color: 0xfffde7, emissive: 0xfff59d, emissiveIntensity: 1.3 });
    const MAT_RED_LED = new THREE.MeshStandardMaterial({ color: 0xff2a3c, emissive: 0xff1122, emissiveIntensity: 1.4 });
    const MAT_AMBER_LED = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.4 });
    const MAT_LAMP_GLOW = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfde68a, emissiveIntensity: 1.2 });

    // ==================== 1. ARTICULATED RUNNER MODEL ====================
    function buildRunnerModel() {
      const root = new THREE.Group();
      const parts = {};
      const bodyGrp = new THREE.Group();
      root.add(bodyGrp);
      parts.bodyGrp = bodyGrp;

      const torsoMat = new THREE.MeshStandardMaterial({ color: 0x00a8ff, roughness: 0.52 });
      const pantsMat = new THREE.MeshStandardMaterial({ color: 0x243b6b, roughness: 0.65 });
      const capMat = new THREE.MeshStandardMaterial({ color: 0xff2e55, roughness: 0.42 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xffcca3, roughness: 0.58 });
      const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2616, roughness: 0.72 });
      const shoeMat = new THREE.MeshStandardMaterial({ color: 0xff3b30, roughness: 0.45 });
      const superShoeMat = new THREE.MeshStandardMaterial({ color: 0x00ff88, emissive: 0x00b85c, emissiveIntensity: 0.55, roughness: 0.3 });
      parts.mats = { torsoMat, pantsMat, capMat, skinMat, shoeMat, hairMat };

      // Sculpted Hoodie Torso + Kangaroo Pocket + Hood Collar + Belt
      const torso = makeLimbSegment(0.28, 0.25, 0.56, torsoMat);
      torso.scale.set(1.18, 1.0, 0.76);
      torso.position.set(0, 1.18, 0);
      bodyGrp.add(torso);

      const hoodCollar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.08, 8, 16), torsoMat);
      hoodCollar.rotation.x = Math.PI * 0.44;
      hoodCollar.position.set(0, 1.48, 0.05);
      bodyGrp.add(hoodCollar);

      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.06), torsoMat);
      pocket.position.set(0, 0.99, -0.20);
      bodyGrp.add(pocket);

      const strapGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.24, 6);
      for (const sx of [-0.08, 0.08]) {
        const sMesh = new THREE.Mesh(strapGeo, MAT_WHITE);
        sMesh.position.set(sx, 1.32, -0.22);
        bodyGrp.add(sMesh);
      }

      const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12), pantsMat);
      pelvis.scale.set(1.1, 1, 0.78);
      pelvis.position.set(0, 0.84, 0);
      bodyGrp.add(pelvis);

      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.40), MAT_BLACK);
      belt.position.set(0, 0.89, 0);
      bodyGrp.add(belt);

      // Street Backpack + Straps + Dual-Nozzle Paint Jetpack
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.50, 0.20), TEX.matDarkMetal);
      pack.position.set(0, 1.21, 0.24);
      pack.castShadow = true;
      bodyGrp.add(pack);
      for (const sx of [-0.15, 0.15]) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.36), MAT_BLACK);
        st.position.set(sx, 1.24, 0.04);
        bodyGrp.add(st);
      }

      const jetPackGroup = new THREE.Group();
      const jetCanMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, metalness: 0.65, roughness: 0.3 });
      const jetFlameMat = new THREE.MeshBasicMaterial({ color: 0xffd426 });
      const jetFlames = [];
      for (const jx of [-0.16, 0.16]) {
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.56, 12), jetCanMat);
        can.position.set(jx, 1.22, 0.34);
        const capC = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), MAT_CHROME);
        capC.position.set(jx, 1.50, 0.34);
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 0.16, 10), TEX.matDarkMetal);
        nozzle.position.set(jx, 0.88, 0.34);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.68, 10), jetFlameMat);
        flame.rotation.x = Math.PI;
        flame.position.set(jx, 0.50, 0.34);
        jetFlames.push(flame);
        jetPackGroup.add(can, capC, nozzle, flame);
      }
      const jetBridge = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.10, 0.10), MAT_CHROME);
      jetBridge.position.set(0, 1.28, 0.34);
      jetPackGroup.add(jetBridge);
      jetPackGroup.visible = false;
      bodyGrp.add(jetPackGroup);
      parts.jetPackGroup = jetPackGroup;
      parts.jetFlames = jetFlames;

      // Sculpted Head + Face (Eyes, Brows, Hair, Ears) + Peaked Cap + Cyber Visor
      const headGrp = new THREE.Group();
      headGrp.position.set(0, 1.62, 0);
      bodyGrp.add(headGrp);

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 10), skinMat);
      neck.position.set(0, -0.02, 0);
      headGrp.add(neck);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.255, 16, 14), skinMat);
      head.position.set(0, 0.21, 0);
      head.castShadow = true;
      headGrp.add(head);

      for (const ex of [-0.24, 0.24]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), skinMat);
        ear.position.set(ex, 0.20, 0.02);
        headGrp.add(ear);
      }

      for (const ex of [-0.085, 0.085]) {
        const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), MAT_WHITE);
        sclera.position.set(ex, 0.22, -0.225);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), MAT_BLACK);
        pupil.position.set(ex, 0.22, -0.255);
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 0.03), hairMat);
        brow.position.set(ex, 0.28, -0.235);
        headGrp.add(sclera, pupil, brow);
      }

      const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.258, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
      hairBack.position.set(0, 0.22, 0.03);
      hairBack.rotation.x = 0.25;
      headGrp.add(hairBack);

      const capGrp = new THREE.Group();
      capGrp.position.set(0, 0.25, 0);
      capGrp.rotation.x = -0.08;
      const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.272, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), capMat);
      const capBtn = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), capMat);
      capBtn.position.set(0, 0.275, 0);
      const brimShape = new THREE.Shape();
      brimShape.absarc(0, 0, 0.26, 0, Math.PI, false);
      const brimGeo = new THREE.ExtrudeGeometry(brimShape, { depth: 0.028, bevelEnabled: false });
      brimGeo.rotateX(-Math.PI / 2);
      const brim = new THREE.Mesh(brimGeo, capMat);
      brim.position.set(0, 0.02, -0.14);
      capGrp.add(capDome, capBtn, brim);
      headGrp.add(capGrp);

      // Glowing Cyber Argan Visor (shown for Cyber Argan character)
      const visorMat = new THREE.MeshStandardMaterial({ color: 0x00f5ff, emissive: 0x00d9ff, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.5 });
      const visorMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.268, 0.268, 0.10, 16, 1, false, Math.PI * 0.65, Math.PI * 0.7), visorMat);
      visorMesh.position.set(0, 0.22, 0);
      visorMesh.visible = false;
      headGrp.add(visorMesh);
      parts.visorMesh = visorMesh;

      // Sculpted Arms + Hands + Spray Can (shown on Title screen)
      function buildArm(side) {
        const arm = new THREE.Group();
        arm.position.set(side * 0.40, 1.44, 0);
        const sleeve = makeLimbSegment(0.095, 0.082, 0.44, torsoMat);
        sleeve.position.y = -0.22;
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.06, 10), capMat);
        band.position.y = -0.45;
        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), skinMat);
        hand.position.y = -0.52;
        arm.add(sleeve, band, hand);
        return arm;
      }
      const armL = buildArm(-1);
      const armR = buildArm(1);

      // Graffiti Spray Paint Can in right hand
      const sprayCan = new THREE.Group();
      const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.19, 10), new THREE.MeshStandardMaterial({ color: 0x00f0ff, metalness: 0.5, roughness: 0.3 }));
      const canTop = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 0.04, 10), MAT_WHITE);
      canTop.position.y = 0.11;
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.03, 8), MAT_RED_LED);
      nozzle.position.y = 0.14;
      sprayCan.add(canBody, canTop, nozzle);
      sprayCan.position.set(0, -0.55, -0.07);
      sprayCan.rotation.x = Math.PI * 0.42;
      armR.add(sprayCan);
      parts.sprayCan = sprayCan;

      bodyGrp.add(armL, armR);
      parts.armL = armL;
      parts.armR = armR;

      // Sculpted Legs + Multi-Part Sneakers + Spring-Loaded Super Sneakers
      function buildLeg(side) {
        const leg = new THREE.Group();
        leg.position.set(side * 0.16, 0.78, 0);
        const trouser = makeLimbSegment(0.115, 0.095, 0.56, pantsMat);
        trouser.position.y = -0.28;
        leg.add(trouser);

        // Detailed Multi-Part Sneaker
        const shoeGrp = new THREE.Group();
        shoeGrp.position.set(0, -0.64, -0.05);
        const midsole = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.42), MAT_WHITE);
        midsole.position.y = -0.04;
        const upper = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.36), shoeMat);
        upper.position.set(0, 0.03, 0.02);
        const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), MAT_WHITE);
        toeCap.scale.set(1.0, 0.55, 1.15);
        toeCap.position.set(0, 0.0, -0.17);
        const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.06), shoeMat);
        tongue.position.set(0, 0.09, -0.06);
        shoeGrp.add(midsole, upper, toeCap, tongue);
        leg.add(shoeGrp);

        // Super Sneakers (winged glowing high-top + metallic spring coil beneath)
        const superGrp = new THREE.Group();
        superGrp.position.set(0, -0.63, -0.06);
        const sUpper = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.18, 0.48), superShoeMat);
        sUpper.position.set(0, 0.04, 0);
        const springCoil = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.024, 6, 14), MAT_CHROME);
        springCoil.rotation.x = Math.PI / 2;
        springCoil.position.set(0, -0.07, 0);
        const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.20), MAT_WHITE);
        wingL.position.set(-0.16, 0.10, 0.08);
        wingL.rotation.z = 0.35;
        const wingR = wingL.clone();
        wingR.position.x = 0.16;
        wingR.rotation.z = -0.35;
        superGrp.add(sUpper, springCoil, wingL, wingR);
        superGrp.visible = false;
        leg.add(superGrp);

        return { leg, superGrp };
      }

      const lData = buildLeg(-1);
      const rData = buildLeg(1);
      bodyGrp.add(lData.leg, rData.leg);
      parts.legL = lData.leg;
      parts.legR = rData.leg;
      parts.superL = lData.superGrp;
      parts.superR = rData.superGrp;

      // Sculpted Extruded Hoverboard + Underside Glowing Repulsors
      const boardMat = new THREE.MeshStandardMaterial({ color: 0xff8800, emissive: 0x331200, metalness: 0.35, roughness: 0.25 });
      const boardTrimMat = new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00aaff, emissiveIntensity: 0.9, roughness: 0.2 });
      const boardGrp = new THREE.Group();
      const boardShape = makeRoundedRectShape(0.68, 1.88, 0.32);
      const deckGeo = new THREE.ExtrudeGeometry(boardShape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 });
      deckGeo.rotateX(Math.PI / 2);
      const deck = new THREE.Mesh(deckGeo, boardMat);
      deck.position.y = 0.04;
      const trimBand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 1.48), boardTrimMat);
      trimBand.position.y = 0.055;
      boardGrp.add(deck, trimBand);
      for (const tz of [-0.52, 0.52]) {
        const rep = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 8, 16), boardTrimMat);
        rep.rotation.x = Math.PI / 2;
        rep.position.set(0, -0.02, tz);
        boardGrp.add(rep);
      }
      boardGrp.position.y = 0.14;
      boardGrp.visible = false;
      root.add(boardGrp);
      parts.boardGrp = boardGrp;
      parts.boardMat = boardMat;
      parts.boardTrimMat = boardTrimMat;

      // Orbiting Horseshoe Magnet Halo
      const magnetHalo = new THREE.Group();
      const arcMat = new THREE.MeshStandardMaterial({ color: 0xff2e55, emissive: 0x990022, emissiveIntensity: 0.5, roughness: 0.3 });
      const shoeArc = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.08, 10, 20, Math.PI), arcMat);
      const tipL = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.18, 10), MAT_CHROME);
      tipL.position.set(-0.46, -0.08, 0);
      const tipR = tipL.clone();
      tipR.position.x = 0.46;
      const magRing = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.03, 6, 24), boardTrimMat);
      magRing.rotation.x = Math.PI / 2;
      magnetHalo.add(shoeArc, tipL, tipR, magRing);
      magnetHalo.position.set(0, 2.38, 0);
      magnetHalo.visible = false;
      root.add(magnetHalo);
      parts.magnetHalo = magnetHalo;

      return { root, parts };
    }

    function applyCrewAndBoardVisuals(parts, crew, board) {
      parts.mats.torsoMat.color.setHex(crew.hoodie);
      parts.mats.pantsMat.color.setHex(crew.pants);
      parts.mats.capMat.color.setHex(crew.cap);
      parts.mats.skinMat.color.setHex(crew.skin);
      parts.mats.shoeMat.color.setHex(crew.shoes);
      if (parts.mats.hairMat && crew.hair !== undefined) parts.mats.hairMat.color.setHex(crew.hair);
      if (parts.visorMesh) parts.visorMesh.visible = crew.id === 'cyber';

      parts.boardMat.color.setHex(board.color);
      parts.boardTrimMat.color.setHex(board.trim);
      parts.boardTrimMat.emissive.setHex(board.trim);
    }

    // ==================== 2. INSPECTOR & GUARD DOG ====================
    function buildInspectorAndDog() {
      const grp = new THREE.Group();
      const uniMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.55 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xffcca3, roughness: 0.6 });
      const hatMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });
      const tieMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });

      const insp = new THREE.Group();
      // Stout rounded inspector torso + shirt V + tie + brass badge
      const torso = makeLimbSegment(0.35, 0.38, 0.62, uniMat);
      torso.scale.set(1.15, 1.0, 0.85);
      torso.position.y = 1.24;
      insp.add(torso);

      const shirtV = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.30, 0.06), MAT_WHITE);
      shirtV.position.set(0, 1.40, -0.29);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.07), tieMat);
      tie.position.set(0, 1.32, -0.30);
      const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 8), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 }));
      badge.rotation.x = Math.PI / 2;
      badge.position.set(0.18, 1.38, -0.30);
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 0.58), MAT_BLACK);
      belt.position.set(0, 0.94, 0);
      insp.add(shirtV, tie, badge, belt);

      // Head + Mustache + Peaked Conductor Hat
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), skinMat);
      head.position.set(0, 1.84, 0);
      const stache = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.10), new THREE.MeshStandardMaterial({ color: 0x475569 }));
      stache.position.set(0, 1.76, -0.26);
      const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.27, 0.16, 14), hatMat);
      capCrown.position.set(0, 2.08, 0);
      const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 0.22), MAT_BLACK);
      capBrim.position.set(0, 2.00, -0.26);
      const hatBadge = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), TEX.matCoin);
      hatBadge.position.set(0, 2.08, -0.30);
      insp.add(head, stache, capCrown, capBrim, hatBadge);

      // Arms + Flashlight in Right Hand
      const inspArmL = new THREE.Group();
      inspArmL.position.set(-0.46, 1.48, 0);
      const aL = makeLimbSegment(0.10, 0.09, 0.48, uniMat);
      aL.position.y = -0.24;
      const hL = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), skinMat);
      hL.position.y = -0.52;
      inspArmL.add(aL, hL);

      const inspArmR = new THREE.Group();
      inspArmR.position.set(0.46, 1.48, 0);
      const aR = makeLimbSegment(0.10, 0.09, 0.48, uniMat);
      aR.position.y = -0.24;
      const hR = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), skinMat);
      hR.position.y = -0.52;
      const flashBody = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 10), MAT_CHROME);
      flashBody.rotation.x = Math.PI * 0.45;
      flashBody.position.set(0, -0.53, -0.10);
      const flashLens = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), MAT_HEADLIGHT);
      flashLens.position.set(0, -0.55, -0.22);
      inspArmR.add(aR, hR, flashBody, flashLens);
      insp.add(inspArmL, inspArmR);

      // Articulated Inspector Legs + Boots
      const legL = new THREE.Group();
      legL.position.set(-0.20, 0.86, 0);
      const lSegL = makeLimbSegment(0.13, 0.11, 0.62, hatMat);
      lSegL.position.y = -0.31;
      const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.40), MAT_BLACK);
      bootL.position.set(0, -0.70, -0.06);
      legL.add(lSegL, bootL);

      const legR = new THREE.Group();
      legR.position.set(0.20, 0.86, 0);
      const lSegR = makeLimbSegment(0.13, 0.11, 0.62, hatMat);
      lSegR.position.y = -0.31;
      const bootR = bootL.clone();
      legR.add(lSegR, bootR);

      insp.add(legL, legR);
      insp.position.x = -0.38;
      grp.add(insp);

      // Articulated Bulldog Guard Dog (4 legs + snout + floppy ears + wagging tail)
      const dog = new THREE.Group();
      const furMat = new THREE.MeshStandardMaterial({ color: 0x8b4513, roughness: 0.72 });
      const snoutMat = new THREE.MeshStandardMaterial({ color: 0xd2b48c, roughness: 0.68 });
      const dogTorso = makeLimbSegment(0.21, 0.19, 0.56, furMat);
      dogTorso.rotation.x = Math.PI / 2;
      dogTorso.position.set(0, 0.48, 0);
      dog.add(dogTorso);

      const dogHead = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), furMat);
      dogHead.position.set(0, 0.66, -0.36);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.18), snoutMat);
      snout.position.set(0, 0.60, -0.52);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), MAT_BLACK);
      nose.position.set(0, 0.64, -0.61);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 6, 12), tieMat);
      collar.rotation.x = Math.PI * 0.25;
      collar.position.set(0, 0.58, -0.25);
      for (const ex of [-0.17, 0.17]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.10), furMat);
        ear.position.set(ex, 0.72, -0.34);
        ear.rotation.z = ex < 0 ? 0.25 : -0.25;
        dog.add(ear);
      }
      dog.add(dogHead, snout, nose, collar);

      const dogLegs = [];
      for (const [lx, lz] of [[-0.14, -0.22], [0.14, -0.22], [-0.14, 0.22], [0.14, 0.22]]) {
        const dl = new THREE.Group();
        dl.position.set(lx, 0.38, lz);
        const dlMesh = makeLimbSegment(0.065, 0.05, 0.28, furMat);
        dlMesh.position.y = -0.14;
        dl.add(dlMesh);
        dog.add(dl);
        dogLegs.push(dl);
      }

      const dogTail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.24, 8), furMat);
      dogTail.position.set(0, 0.56, 0.34);
      dogTail.rotation.x = 0.65;
      dog.add(dogTail);

      dog.position.set(0.76, 0, -0.28);
      grp.add(dog);

      return { grp, inspArmL, inspArmR, legL, legR, dog, dogLegs, dogTail };
    }

    // ==================== 3. SUBWAY TRAIN CAR + BOGIES + RAMP ====================
    function buildTrainModel(length, hasRamp, isMoving, livIdx) {
      const liv = TEX.trains[livIdx % TEX.trains.length];
      const grp = new THREE.Group();
      const wheels = [];

      // Chamfered Train Profile Extrusion (base body shell sitting above y=0.38 bogie clearance)
      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(-1.02, 0.42);
      bodyShape.lineTo(1.02, 0.42);
      bodyShape.lineTo(1.09, 0.65);
      bodyShape.lineTo(1.09, TRAIN_HEIGHT - 0.34);
      bodyShape.quadraticCurveTo(1.09, TRAIN_HEIGHT, 0.76, TRAIN_HEIGHT);
      bodyShape.lineTo(-0.76, TRAIN_HEIGHT);
      bodyShape.quadraticCurveTo(-1.09, TRAIN_HEIGHT, -1.09, TRAIN_HEIGHT - 0.34);
      bodyShape.lineTo(-1.09, 0.65);
      bodyShape.closePath();

      const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: length - 0.04, bevelEnabled: false });
      bodyGeo.translate(0, 0, -(length - 0.04) * 0.5);
      const bodyShell = new THREE.Mesh(bodyGeo, liv.matBody);
      bodyShell.castShadow = true;
      bodyShell.receiveShadow = true;
      grp.add(bodyShell);

      // Flush exact-UV Plane Panels so windows, twin doors, graffiti, and headlights never stretch!
      const sidePanelGeo = new THREE.PlaneGeometry(length - 0.16, 2.38);
      const leftPanel = new THREE.Mesh(sidePanelGeo, liv.matSide);
      leftPanel.position.set(-1.094, 1.62, 0);
      leftPanel.rotation.y = -Math.PI / 2;
      const rightPanel = new THREE.Mesh(sidePanelGeo, liv.matSide);
      rightPanel.position.set(1.094, 1.62, 0);
      rightPanel.rotation.y = Math.PI / 2;
      grp.add(leftPanel, rightPanel);

      const cabGeo = new THREE.PlaneGeometry(1.94, 2.52);
      const frontPanel = new THREE.Mesh(cabGeo, liv.matFront);
      frontPanel.position.set(0, 1.72, length * 0.5 + 0.01);
      const backPanel = new THREE.Mesh(cabGeo, liv.matFront);
      backPanel.position.set(0, 1.72, -length * 0.5 - 0.01);
      backPanel.rotation.y = Math.PI;
      grp.add(frontPanel, backPanel);

      const roofPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.78, length - 0.12), liv.matRoof);
      roofPanel.rotation.x = -Math.PI / 2;
      roofPanel.position.set(0, TRAIN_HEIGHT + 0.005, 0);
      roofPanel.receiveShadow = true;
      grp.add(roofPanel);

      // Front & Back Bumpers + Couplers + Raised Headlight Bezels
      for (const dir of [-1, 1]) {
        const zEnd = dir * (length * 0.5 + 0.08);
        const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.22, 0.18), MAT_RUBBER);
        bumper.position.set(0, 0.42, zEnd);
        const coupler = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.24), TEX.matDarkMetal);
        coupler.position.set(0, 0.34, zEnd + dir * 0.12);
        grp.add(bumper, coupler);

        for (const hx of [-0.66, 0.66]) {
          const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.06, 12), MAT_CHROME);
          bezel.rotation.x = Math.PI / 2;
          bezel.position.set(hx, 1.06, zEnd - dir * 0.04);
          const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.07, 12), MAT_HEADLIGHT);
          bulb.rotation.x = Math.PI / 2;
          bulb.position.set(hx, 1.06, zEnd - dir * 0.03);
          grp.add(bezel, bulb);
        }
      }

      // Volumetric Headlight Cones on Moving Oncoming Trains
      if (isMoving) {
        const beamMat = new THREE.MeshBasicMaterial({
          color: 0xfff5b0,
          transparent: true,
          opacity: 0.13,
          depthWrite: false
        });
        for (const hx of [-0.66, 0.66]) {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.95, 9.5, 12, 1, true), beamMat);
          cone.rotation.x = -Math.PI / 2;
          cone.position.set(hx, 0.96, length * 0.5 + 4.8);
          grp.add(cone);
        }
      }

      // Bogies + Spinning Steel Rail Wheels under the car
      const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.12, 14);
      wheelGeo.rotateZ(Math.PI / 2);
      const axleGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.65, 8);
      axleGeo.rotateZ(Math.PI / 2);
      for (const bz of [-length * 0.32, length * 0.32]) {
        const bogieFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.24, 2.8), TEX.matDarkMetal);
        bogieFrame.position.set(0, 0.32, bz);
        grp.add(bogieFrame);
        for (const az of [-0.92, 0.92]) {
          const axle = new THREE.Mesh(axleGeo, TEX.matDarkMetal);
          axle.position.set(0, 0.28, bz + az);
          const wL = new THREE.Mesh(wheelGeo, TEX.matSteelRail);
          wL.position.set(-0.74, 0.28, bz + az);
          const wR = new THREE.Mesh(wheelGeo, TEX.matSteelRail);
          wR.position.set(0.74, 0.28, bz + az);
          grp.add(axle, wL, wR);
          wheels.push(wL, wR);
        }
      }

      // Detailed Roof HVAC Units + Vents + Roof Grab Rails
      for (const rz of [-length * 0.26, length * 0.22]) {
        const ac = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.18, 1.85), TEX.matDarkMetal);
        ac.position.set(0, TRAIN_HEIGHT + 0.09, rz);
        const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.21, 12), MAT_CHROME);
        vent.position.set(0, TRAIN_HEIGHT + 0.10, rz + 0.45);
        grp.add(ac, vent);
      }
      const railGeo = new THREE.CylinderGeometry(0.025, 0.025, length - 0.8, 6);
      railGeo.rotateX(Math.PI / 2);
      for (const rx of [-0.82, 0.82]) {
        const r = new THREE.Mesh(railGeo, MAT_CHROME);
        r.position.set(rx, TRAIN_HEIGHT + 0.09, 0);
        grp.add(r);
      }

      // Steel Diamond-Plate Boarding Ramp + Side Safety Rails
      if (hasRamp) {
        const diag = Math.hypot(TRAIN_RAMP_LEN, TRAIN_HEIGHT);
        const angle = Math.atan2(TRAIN_HEIGHT, TRAIN_RAMP_LEN);
        const rZ = length * 0.5 + TRAIN_RAMP_LEN * 0.5;

        const deck = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.20, diag), TEX.matRamp);
        deck.position.set(0, TRAIN_HEIGHT * 0.5 - 0.08, rZ);
        deck.rotation.x = angle;
        deck.castShadow = true;
        deck.receiveShadow = true;
        grp.add(deck);

        // Twin Steel Guard Rails on Ramp Sides
        for (const sx of [-1.02, 1.02]) {
          const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, diag), TEX.matDarkMetal);
          topRail.position.set(sx, TRAIN_HEIGHT * 0.5 + 0.28, rZ);
          topRail.rotation.x = angle;
          grp.add(topRail);
        }
        const strut = new THREE.Mesh(new THREE.BoxGeometry(1.75, TRAIN_HEIGHT * 0.55, 0.22), TEX.matDarkMetal);
        strut.position.set(0, TRAIN_HEIGHT * 0.27, length * 0.5 + 1.1);
        grp.add(strut);
      }

      return { grp, wheels };
    }

    // ==================== 4. WORLD CHUNK SCENERY ====================
    function buildChunkScenery(zStart, CHUNK_LEN, LANE_X) {
      const grp = new THREE.Group();
      grp.position.z = zStart;

      // Ground trackbed
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(10.8, CHUNK_LEN), TEX.matTrack);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(0, 0, -CHUNK_LEN * 0.5);
      ground.receiveShadow = true;
      grp.add(ground);

      // 6 Continuous 3D Steel Rails along the 3 Tracks
      const railGeo = new THREE.BoxGeometry(0.10, 0.12, CHUNK_LEN);
      for (const lx of LANE_X) {
        for (const rx of [-0.66, 0.66]) {
          const rail = new THREE.Mesh(railGeo, TEX.matSteelRail);
          rail.position.set(lx + rx, 0.06, -CHUNK_LEN * 0.5);
          rail.receiveShadow = true;
          grp.add(rail);
        }
      }

      // 3D Oak Sleepers InstancedMesh (1 draw call for all 3 lanes across chunk!)
      const tiesPerLane = 28;
      const tiesTotal = tiesPerLane * LANE_X.length;
      const tieGeo = new THREE.BoxGeometry(1.88, 0.055, 0.28);
      const tiesInst = new THREE.InstancedMesh(tieGeo, TEX.matWood, tiesTotal);
      tiesInst.receiveShadow = true;
      tiesInst.frustumCulled = false;
      const dummy = new THREE.Object3D();
      let idx = 0;
      for (const lx of LANE_X) {
        for (let i = 0; i < tiesPerLane; i++) {
          dummy.position.set(lx, 0.025, -1.0 - (i * CHUNK_LEN) / tiesPerLane);
          dummy.updateMatrix();
          tiesInst.setMatrixAt(idx++, dummy.matrix);
        }
      }
      tiesInst.instanceMatrix.needsUpdate = true;
      grp.add(tiesInst);

      // Left & Right Concrete Metro Platforms + Benches + Lamps
      const curbGeo = new THREE.BoxGeometry(2.6, 0.92, CHUNK_LEN);
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, TEX.matPlatform);
        curb.position.set(side * 6.7, 0.46, -CHUNK_LEN * 0.5);
        curb.receiveShadow = true;
        grp.add(curb);

        // Concrete depot graffiti perimeter wall + coping + pilasters
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.8, CHUNK_LEN), TEX.matWall);
        wall.position.set(side * 8.15, 1.9, -CHUNK_LEN * 0.5);
        grp.add(wall);

        const coping = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.24, CHUNK_LEN), TEX.matConcrete);
        coping.position.set(side * 8.15, 3.9, -CHUNK_LEN * 0.5);
        grp.add(coping);

        for (let pz = -7; pz > -CHUNK_LEN; pz -= 14) {
          const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.85, 4.0, 0.65), TEX.matConcrete);
          pilaster.position.set(side * 8.0, 2.0, pz);
          grp.add(pilaster);
        }

        // Station Bench + Streetlamps on each platform
        const bench = new THREE.Group();
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 2.4), TEX.matWood);
        seat.position.y = 0.48;
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 2.4), TEX.matWood);
        back.position.set(side * 0.26, 0.72, 0);
        for (const lz of [-0.9, 0.9]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 0.10), TEX.matDarkMetal);
          leg.position.set(0, 0.24, lz);
          bench.add(leg);
        }
        bench.add(seat, back);
        bench.position.set(side * 6.8, 0.92, -CHUNK_LEN * 0.5);
        grp.add(bench);

        for (const lampZ of [-14, -42]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.8, 8), TEX.matDarkMetal);
          pole.position.set(side * 6.3, 3.3, lampZ);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.10, 0.10), TEX.matDarkMetal);
          arm.position.set(side * 5.8, 5.65, lampZ);
          const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.22), MAT_LAMP_GLOW);
          bulb.position.set(side * 5.35, 5.56, lampZ);
          grp.add(pole, arm, bulb);
        }
      }

      // Detailed Trussed Overhead Catenary Gantries + 3 Contact Wires
      const towerGeo = new THREE.BoxGeometry(0.30, 6.5, 0.30);
      const trussBeamGeo = new THREE.BoxGeometry(11.4, 0.26, 0.28);
      for (const az of [-12, -40]) {
        const tL = new THREE.Mesh(towerGeo, TEX.matDarkMetal);
        tL.position.set(-5.35, 3.25, az);
        const tR = new THREE.Mesh(towerGeo, TEX.matDarkMetal);
        tR.position.set(5.35, 3.25, az);
        const beamTop = new THREE.Mesh(trussBeamGeo, TEX.matDarkMetal);
        beamTop.position.set(0, 6.35, az);
        const beamBot = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.14, 0.18), TEX.matDarkMetal);
        beamBot.position.set(0, 5.85, az);
        grp.add(tL, tR, beamTop, beamBot);

        for (const lx of LANE_X) {
          const dropper = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 6), MAT_CHROME);
          dropper.position.set(lx, 5.65, az);
          grp.add(dropper);
        }
      }
      const wireGeo = new THREE.CylinderGeometry(0.025, 0.025, CHUNK_LEN, 6);
      wireGeo.rotateX(Math.PI / 2);
      for (const lx of LANE_X) {
        const wire = new THREE.Mesh(wireGeo, TEX.matDarkMetal);
        wire.position.set(lx, 5.32, -CHUNK_LEN * 0.5);
        grp.add(wire);
      }

      // Architectural City Skyline Buildings (cornice, awnings, rooftop AC / water tower)
      for (let bz = -9; bz > -CHUNK_LEN; bz -= 18) {
        for (const side of [-1, 1]) {
          const w = 7.0 + Math.random() * 4.5;
          const h = 13 + Math.random() * 17;
          const d = 13 + Math.random() * 4;
          const bx = side * (12.8 + w * 0.5);
          const bMat = TEX.matBuildings[Math.floor(Math.random() * TEX.matBuildings.length)];
          const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bMat);
          bldg.position.set(bx, h * 0.5 - 0.5, bz);
          grp.add(bldg);

          const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.65, d + 0.45), TEX.matConcrete);
          cornice.position.set(bx, h - 0.3, bz);
          grp.add(cornice);

          // Rooftop AC penthouse or wooden water tank
          if (Math.random() < 0.55) {
            const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 12), TEX.matWood);
            tank.position.set(bx, h + 1.8, bz);
            const roofCone = new THREE.Mesh(new THREE.ConeGeometry(1.25, 0.9, 12), TEX.matDarkMetal);
            roofCone.position.set(bx, h + 3.3, bz);
            const legs = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), TEX.matDarkMetal);
            legs.position.set(bx, h + 0.5, bz);
            grp.add(tank, roofCone, legs);
          } else {
            const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 2.6), TEX.matDarkMetal);
            hvac.position.set(bx, h + 0.65, bz);
            grp.add(hvac);
          }
        }
      }

      return { grp };
    }

    // ==================== 5. DETAILED BARRIERS & BEACONS ====================
    function buildBarrierModel(kind) {
      const grp = new THREE.Group();
      const beacons = [];
      let topY = 1.15;

      if (kind === 'hurdle') {
        const board = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.66, 0.28), TEX.matHazard);
        board.position.y = 0.84;
        board.castShadow = true;
        grp.add(board);

        for (const lx of [-0.95, 0.95]) {
          for (const ang of [-0.22, 0.22]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 0.10), TEX.matDarkMetal);
            leg.position.set(lx, 0.50, ang * 0.7);
            leg.rotation.x = ang;
            grp.add(leg);
          }
          const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.14, 10), MAT_AMBER_LED);
          beacon.position.set(lx, 1.23, 0);
          grp.add(beacon);
          beacons.push(beacon);
        }
        topY = 1.15;
      } else if (kind === 'slide') {
        const board = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.28, 0.30), TEX.matHazard);
        board.position.y = 2.06;
        board.castShadow = true;
        grp.add(board);

        for (const lx of [-1.02, 1.02]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.8, 0.22), TEX.matDarkMetal);
          post.position.set(lx, 1.4, 0);
          const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.48), TEX.matConcrete);
          base.position.set(lx, 0.06, 0);
          grp.add(post, base);
        }
        topY = 2.75;
      } else {
        // Jersey concrete base + tall hazard barricade + red warning lights
        const jerseyShape = new THREE.Shape();
        jerseyShape.moveTo(-0.34, 0);
        jerseyShape.lineTo(0.34, 0);
        jerseyShape.lineTo(0.16, 0.85);
        jerseyShape.lineTo(-0.16, 0.85);
        jerseyShape.closePath();
        const jerseyGeo = new THREE.ExtrudeGeometry(jerseyShape, { depth: 2.24, bevelEnabled: false });
        jerseyGeo.translate(0, 0, -1.12);
        jerseyGeo.rotateY(Math.PI / 2);
        const jersey = new THREE.Mesh(jerseyGeo, TEX.matConcrete);
        jersey.castShadow = true;
        grp.add(jersey);

        const panel = new THREE.Mesh(new THREE.BoxGeometry(2.16, 1.52, 0.26), TEX.matHazard);
        panel.position.y = 1.62;
        panel.castShadow = true;
        grp.add(panel);

        for (const lx of [-0.92, 0.92]) {
          const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.10, 10, 8), MAT_RED_LED);
          beacon.position.set(lx, 2.46, 0);
          grp.add(beacon);
          beacons.push(beacon);
        }
        topY = 2.5;
      }

      return { grp, beacons, topY };
    }

    // ==================== 6. COINS & 3D POWERUPS ====================
    function buildCoinMesh() {
      const grp = new THREE.Group();
      const disc = new THREE.Mesh(GEO_COIN_DISC, TEX.matCoin);
      const rim = new THREE.Mesh(GEO_COIN_RIM, TEX.matCoin);
      grp.add(disc, rim);
      return grp;
    }

    function buildPowerupModel(kind) {
      const grp = new THREE.Group();
      if (kind === 'jetpack') {
        const tankMat = new THREE.MeshStandardMaterial({ color: 0xff5500, emissive: 0xcc2200, emissiveIntensity: 0.45, metalness: 0.55, roughness: 0.25 });
        for (const x of [-0.20, 0.20]) {
          const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.66, 12), tankMat);
          const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), MAT_CHROME);
          cap.position.y = 0.33;
          const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.16, 10), TEX.matDarkMetal);
          noz.position.y = -0.40;
          const g = new THREE.Group();
          g.position.x = x;
          g.add(tank, cap, noz);
          grp.add(g);
        }
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.14), MAT_CHROME);
        grp.add(bar);
      } else if (kind === 'sneakers') {
        const greenMat = new THREE.MeshStandardMaterial({ color: 0x00ff88, emissive: 0x009944, emissiveIntensity: 0.55, roughness: 0.3 });
        for (const [sx, sz] of [[-0.20, 0.08], [0.20, -0.08]]) {
          const boot = new THREE.Group();
          const sole = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.52), MAT_WHITE);
          const up = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.46), greenMat);
          up.position.y = 0.14;
          const wing = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.22), MAT_WHITE);
          wing.position.set(sx < 0 ? -0.15 : 0.15, 0.20, 0.10);
          boot.add(sole, up, wing);
          boot.position.set(sx, 0, sz);
          grp.add(boot);
        }
      } else if (kind === 'magnet') {
        const redMat = new THREE.MeshStandardMaterial({ color: 0xff2e55, emissive: 0x990022, emissiveIntensity: 0.5, roughness: 0.3 });
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.11, 10, 18, Math.PI), redMat);
        for (const sx of [-0.36, 0.36]) {
          const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.22, 10), MAT_CHROME);
          tip.position.set(sx, -0.11, 0);
          grp.add(tip);
        }
        grp.add(arc);
      } else if (kind === 'mult2x') {
        const starMat = new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x0088ff, emissiveIntensity: 0.75, metalness: 0.4, roughness: 0.2 });
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), starMat);
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 8, 20), TEX.matCoin);
        grp.add(core, halo);
      } else {
        // Mystery Box Chest
        const chestMat = new THREE.MeshStandardMaterial({ color: 0x9333ea, emissive: 0x581c87, emissiveIntensity: 0.45, roughness: 0.35 });
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 0.64), chestMat);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.76, 10, 1, false, 0, Math.PI), chestMat);
        lid.rotation.z = Math.PI / 2;
        lid.position.y = 0.31;
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.14, 0.68), TEX.matCoin);
        band.position.y = 0.08;
        const lock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.08), TEX.matCoin);
        lock.position.set(0, 0.26, 0.34);
        grp.add(base, lid, band, lock);
      }
      return grp;
    }

    // ==================== 7. SKY PROPS (SUN & 3D CLOUDS) ====================
    function buildSkyProps() {
      const grp = new THREE.Group();
      const sunDisc = new THREE.Mesh(
        new THREE.SphereGeometry(7.5, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff8c8 })
      );
      sunDisc.position.set(42, 58, -175);
      grp.add(sunDisc);

      const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0 });
      const clouds = [];
      for (let i = 0; i < 8; i++) {
        const c = new THREE.Group();
        for (let p = 0; p < 4; p++) {
          const r = 2.6 + (p % 2) * 1.1;
          const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), cloudMat);
          puff.scale.y = 0.55;
          puff.position.set((p - 1.5) * 2.4, (p % 2) * 0.7, (p % 3 - 1) * 1.1);
          c.add(puff);
        }
        c.position.set(((i % 2 === 0 ? -1 : 1) * (24 + (i * 9) % 35)), 30 + (i * 7) % 16, -50 - i * 24);
        grp.add(c);
        clouds.push(c);
      }
      return { grp, sunDisc, clouds };
    }

    return {
      buildRunnerModel,
      applyCrewAndBoardVisuals,
      buildInspectorAndDog,
      buildTrainModel,
      buildChunkScenery,
      buildBarrierModel,
      buildCoinMesh,
      buildPowerupModel,
      buildSkyProps
    };
  }

  window.SubwayModels = { createFactory };
})();
