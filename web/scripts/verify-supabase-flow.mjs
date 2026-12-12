#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, "..");
const envPath = path.join(webDir, ".env.local");

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Falta ${filePath}. Ejecuta 'npm run supabase:env' primero.`);
  }
  const map = {};
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map[key] = val;
  }
  return map;
}

const env = loadDotEnv(envPath);
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

assert.ok(supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL requerida en .env.local");
assert.ok(anonKey, "NEXT_PUBLIC_SUPABASE_ANON_KEY requerida en .env.local");
assert.ok(serviceRoleKey, "SUPABASE_SERVICE_ROLE_KEY requerida en .env.local");

const clientOpts = {
  auth: { persistSession: false, autoRefreshToken: false },
};

const anonClient = createClient(supabaseUrl, anonKey, clientOpts);
const userAClient = createClient(supabaseUrl, anonKey, clientOpts);
const userBClient = createClient(supabaseUrl, anonKey, clientOpts);
const serviceClient = createClient(supabaseUrl, serviceRoleKey, clientOpts);

const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const emailA = `verify-a-${runId}@local.test`;
const emailB = `verify-b-${runId}@local.test`;
const password = `BratzVerify!${runId}`;
const testDollOverrideId = `verify-override-${runId}`;

// Valid 1x1 transparent PNG
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

let userAId = null;
let userBId = null;

function stepLog(num, label) {
  console.log(`  [PASS ${num}/10] ${label}`);
}

try {
  console.log(`Verificando flujo Supabase completo contra ${supabaseUrl} ...`);

  // 1. Registro de dos usuarios temporales
  const signUpA = await userAClient.auth.signUp({
    email: emailA,
    password,
    options: { data: { display_name: "Usuario A" } },
  });
  assert.ifError(signUpA.error);
  assert.ok(signUpA.data.user, "User A debe crearse");
  assert.ok(signUpA.data.session, "User A debe recibir sesión local sin confirmación");
  userAId = signUpA.data.user.id;

  const signUpB = await userBClient.auth.signUp({
    email: emailB,
    password,
    options: { data: { display_name: "Usuario B" } },
  });
  assert.ifError(signUpB.error);
  assert.ok(signUpB.data.user, "User B debe crearse");
  assert.ok(signUpB.data.session, "User B debe recibir sesión local sin confirmación");
  userBId = signUpB.data.user.id;
  stepLog(1, "Auth signUp crea sesiones locales para User A y User B");

  // 2. Verificar trigger on_auth_user_created en profiles
  const profARes = await userAClient
    .from("profiles")
    .select("id, display_name, is_admin")
    .eq("id", userAId)
    .single();
  assert.ifError(profARes.error);
  assert.equal(profARes.data.display_name, "Usuario A");
  assert.equal(profARes.data.is_admin, false);

  const profBRes = await userBClient
    .from("profiles")
    .select("id, display_name, is_admin")
    .eq("id", userBId)
    .single();
  assert.ifError(profBRes.error);
  assert.equal(profBRes.data.is_admin, false);
  stepLog(2, "Trigger on_auth_user_created crea profiles con is_admin = false");

  // 3. Intento de escalada de privilegios (is_admin = true) debe fallar por RLS
  const escRes = await userAClient
    .from("profiles")
    .update({ is_admin: true })
    .eq("id", userAId);
  assert.ok(escRes.error, "Actualizar is_admin desde cliente debe fallar por RLS");

  const recheckProfA = await userAClient
    .from("profiles")
    .select("is_admin")
    .eq("id", userAId)
    .single();
  assert.ifError(recheckProfA.error);
  assert.equal(recheckProfA.data.is_admin, false);
  stepLog(3, "RLS bloquea la auto-promoción a is_admin = true");

  // 4. Actualización de preferencias de perfil propias
  const upsertPref = await userAClient
    .from("profiles")
    .upsert(
      {
        id: userAId,
        display_name: "Kore Local",
        theme_accent: "monster",
        card_size: 310,
      },
      { onConflict: "id" },
    )
    .select("display_name, theme_accent, card_size")
    .single();
  assert.ifError(upsertPref.error);
  assert.equal(upsertPref.data.display_name, "Kore Local");
  assert.equal(upsertPref.data.theme_accent, "monster");
  assert.equal(upsertPref.data.card_size, 310);

  const upsertBudget = await userAClient
    .from("profiles")
    .upsert(
      {
        id: userAId,
        monthly_budget: 120.5,
      },
      { onConflict: "id" },
    )
    .select("monthly_budget")
    .single();
  assert.ifError(upsertBudget.error);
  assert.equal(Number(upsertBudget.data.monthly_budget), 120.5);
  stepLog(4, "Usuario puede actualizar sus propias preferencias y presupuesto en profiles");

  // 5. Escritura y lectura en user_doll_states, user_shop_states, user_purchases, user_goals, user_custom_dolls, user_photos
  const dollId = `verify-doll-${runId}`;
  const stateUpsert = await userAClient.from("user_doll_states").upsert(
    {
      user_id: userAId,
      doll_id: dollId,
      owned: true,
      wish: false,
      fav: true,
      note: "Caja original completa",
      custom_cover_photo_id: `uphoto-${runId}`,
      display_status: "stored",
      shop_price: 450,
      wish_priority: "grail",
      wish_target_price: 55.5,
      wish_link: "https://example.com/bratz",
      last_shop_purchased_at: "2026-12-01T10:00:00.000Z",
      last_shop_returned_at: "2026-12-05T15:30:00.000Z",
      shop_purchase_count: 2,
      shop_return_count: 1,
    },
    { onConflict: "user_id,doll_id" },
  );
  assert.ifError(stateUpsert.error);

  const purchaseUpsert = await userAClient.from("user_purchases").upsert(
    {
      user_id: userAId,
      id: `pur-${runId}`,
      doll_id: dollId,
      title: "Bratz Cloe Collector",
      brand: "Bratz",
      price: 45.5,
      currency: "EUR",
      purchase_date: "2026-12-10",
      store: "Vinted",
      condition: "complete",
    },
    { onConflict: "user_id,id" },
  );
  assert.ifError(purchaseUpsert.error);

  const shopUpsert = await userAClient.from("user_shop_states").upsert(
    {
      user_id: userAId,
      enabled: true,
      shop_name: "Boutique Prueba",
      points_balance: 700,
      daily_points: 150,
      default_doll_price: 300,
      streak_days: 2,
      linked_card: {
        uid: "04:AA:BB:CC",
        label: "Pase Dorado",
        style: "champagne",
        linkedAt: new Date().toISOString(),
        iosToken: "testtoken123",
      },
      sound_enabled: true,
      transactions: [],
      rotation_log: [
        {
          id: `rot-${runId}`,
          type: "return",
          createdAt: "2026-12-05T15:30:00.000Z",
          items: [{ dollId, title: "Bratz Cloe Collector", price: 450 }],
        },
      ],
    },
    { onConflict: "user_id" },
  );
  assert.ifError(shopUpsert.error);

  const goalUpsert = await userAClient.from("user_goals").upsert(
    {
      user_id: userAId,
      id: `goal-${runId}`,
      name: "Meta de prueba",
      type: "characters",
      characters: ["Cloe", "Jade"],
      lines: [],
      doll_ids: [],
      is_active: true,
      sort_order: 0,
    },
    { onConflict: "user_id,id" },
  );
  assert.ifError(goalUpsert.error);

  const customDollUpsert = await userAClient.from("user_custom_dolls").upsert(
    {
      user_id: userAId,
      id: `custom-${runId}`,
      title: "Mi Bratz Custom",
      brand: "Bratz",
      character: "Cloe",
      line: "Mi Colección",
      type: "Mi Muñeca",
    },
    { onConflict: "user_id,id" },
  );
  assert.ifError(customDollUpsert.error);

  const photoMetaUpsert = await userAClient.from("user_photos").upsert(
    {
      user_id: userAId,
      id: `uphoto-${runId}`,
      doll_id: dollId,
      name: "test.png",
      caption: "En estantería",
      storage_path: `${userAId}/test-${runId}.png`,
      width: 1,
      height: 1,
    },
    { onConflict: "user_id,id" },
  );
  assert.ifError(photoMetaUpsert.error);

  const readState = await userAClient
    .from("user_doll_states")
    .select("*")
    .eq("user_id", userAId)
    .eq("doll_id", dollId)
    .single();
  assert.ifError(readState.error);
  assert.equal(readState.data.owned, true);
  assert.equal(readState.data.note, "Caja original completa");
  assert.equal(readState.data.display_status, "stored");
  assert.equal(readState.data.shop_price, 450);
  assert.equal(readState.data.wish_priority, "grail");
  assert.equal(Number(readState.data.wish_target_price), 55.5);
  assert.equal(readState.data.shop_purchase_count, 2);
  assert.equal(readState.data.shop_return_count, 1);
  assert.ok(readState.data.last_shop_purchased_at);
  assert.ok(readState.data.last_shop_returned_at);

  const readPurchase = await userAClient
    .from("user_purchases")
    .select("*")
    .eq("user_id", userAId)
    .eq("id", `pur-${runId}`)
    .single();
  assert.ifError(readPurchase.error);
  assert.equal(Number(readPurchase.data.price), 45.5);

  const readShop = await userAClient
    .from("user_shop_states")
    .select("*")
    .eq("user_id", userAId)
    .single();
  assert.ifError(readShop.error);
  assert.equal(readShop.data.enabled, true);
  assert.equal(readShop.data.points_balance, 700);
  assert.ok(Array.isArray(readShop.data.rotation_log));
  assert.equal(readShop.data.rotation_log.length, 1);
  stepLog(5, "Lectura/escritura OK en user_doll_states, user_shop_states, user_purchases, user_goals, user_custom_dolls y user_photos");

  // 6. Aislamiento RLS entre usuarios
  for (const table of [
    "user_doll_states",
    "user_shop_states",
    "user_purchases",
    "user_goals",
    "user_custom_dolls",
    "user_photos",
  ]) {
    const bRead = await userBClient.from(table).select("*").eq("user_id", userAId);
    assert.ifError(bRead.error);
    assert.equal(
      bRead.data.length,
      0,
      `User B no debe leer filas de User A en ${table}`,
    );
  }
  const bReadProf = await userBClient.from("profiles").select("*").eq("id", userAId);
  assert.ifError(bReadProf.error);
  assert.equal(bReadProf.data.length, 0, "User B no debe leer profile de User A");

  const bSpoofState = await userBClient.from("user_doll_states").insert({
    user_id: userAId,
    doll_id: "spoof-doll",
    owned: true,
  });
  assert.ok(bSpoofState.error, "User B no debe poder insertar con user_id de User A");
  stepLog(6, "Aislamiento RLS entre User A y User B verificado en todas las tablas");

  // 7. Storage privado user-doll-photos + URLs firmadas + aislamiento por carpeta
  const storagePathA = `${userAId}/test-${runId}.png`;
  const upA = await userAClient.storage
    .from("user-doll-photos")
    .upload(storagePathA, TINY_PNG, { contentType: "image/png", upsert: true });
  assert.ifError(upA.error);

  const signedA = await userAClient.storage
    .from("user-doll-photos")
    .createSignedUrl(storagePathA, 60);
  assert.ifError(signedA.error);
  assert.ok(signedA.data?.signedUrl);

  const fetchSigned = await fetch(signedA.data.signedUrl);
  assert.equal(fetchSigned.status, 200, "Signed URL debe devolver HTTP 200");
  const downloadedBuf = Buffer.from(await fetchSigned.arrayBuffer());
  assert.equal(downloadedBuf.length, TINY_PNG.length);

  // Acceso anónimo sin firma debe fallar
  const publicAttempt = await fetch(
    `${supabaseUrl}/storage/v1/object/public/user-doll-photos/${storagePathA}`,
  );
  assert.notEqual(publicAttempt.status, 200, "Bucket privado no debe servir sin firma");

  // User B no puede subir ni firmar en la carpeta de User A
  const upEvil = await userBClient.storage
    .from("user-doll-photos")
    .upload(`${userAId}/evil-${runId}.png`, TINY_PNG, {
      contentType: "image/png",
    });
  assert.ok(upEvil.error, "User B no debe poder subir a la carpeta de User A");

  const signedEvil = await userBClient.storage
    .from("user-doll-photos")
    .createSignedUrl(storagePathA, 60);
  assert.ok(signedEvil.error, "User B no debe poder firmar archivo de User A");

  const rmA = await userAClient.storage
    .from("user-doll-photos")
    .remove([storagePathA]);
  assert.ifError(rmA.error);
  stepLog(7, "Storage privado user-doll-photos, Signed URLs y RLS por carpeta verificados");

  // 8. catalog_overrides: lectura pública, escritura bloqueada a no-admin; tablas privadas bloqueadas a anon
  const anonReadOv = await anonClient.from("catalog_overrides").select("doll_id").limit(5);
  assert.ifError(anonReadOv.error);

  for (const privateTable of [
    "profiles",
    "user_doll_states",
    "user_shop_states",
    "user_purchases",
    "user_goals",
    "user_custom_dolls",
    "user_photos",
  ]) {
    const anonPrivateRead = await anonClient.from(privateTable).select("*").limit(1);
    assert.ok(
      Boolean(anonPrivateRead.error) || (anonPrivateRead.data?.length ?? 0) === 0,
      `anon no debe poder leer filas privadas de ${privateTable}`,
    );
  }

  const nonAdminWriteOv = await userAClient.from("catalog_overrides").insert({
    doll_id: testDollOverrideId,
    title: "No permitido",
  });
  assert.ok(
    nonAdminWriteOv.error,
    "Usuario sin is_admin no debe poder insertar en catalog_overrides",
  );
  stepLog(8, "catalog_overrides permite lectura pública, anon no lee tablas privadas y no-admin no escribe overrides");

  // 9. Promoción a admin via service_role y escritura con JWT de admin
  const promoteRes = await serviceClient
    .from("profiles")
    .update({ is_admin: true })
    .eq("id", userAId);
  assert.ifError(promoteRes.error);

  // Verificar que un admin sigue pudiendo guardar preferencias sin perder is_admin
  const adminPrefUpsert = await userAClient
    .from("profiles")
    .upsert(
      {
        id: userAId,
        display_name: "Admin Kore",
        theme_accent: "bratz",
      },
      { onConflict: "id" },
    )
    .select("display_name, is_admin")
    .single();
  assert.ifError(adminPrefUpsert.error);
  assert.equal(adminPrefUpsert.data.display_name, "Admin Kore");
  assert.equal(adminPrefUpsert.data.is_admin, true, "Admin debe conservar is_admin = true al guardar preferencias");

  const adminInsertOv = await userAClient
    .from("catalog_overrides")
    .insert({
      doll_id: testDollOverrideId,
      title: "Curated Doll",
      admin_notes: "Prueba E2E",
      updated_by: userAId,
    })
    .select("*")
    .single();
  assert.ifError(adminInsertOv.error);
  assert.equal(adminInsertOv.data.title, "Curated Doll");

  const adminUpdateOv = await userAClient
    .from("catalog_overrides")
    .update({ title: "Curated Doll v2" })
    .eq("doll_id", testDollOverrideId)
    .select("title")
    .single();
  assert.ifError(adminUpdateOv.error);
  assert.equal(adminUpdateOv.data.title, "Curated Doll v2");

  const adminDeleteOv = await userAClient
    .from("catalog_overrides")
    .delete()
    .eq("doll_id", testDollOverrideId);
  assert.ifError(adminDeleteOv.error);
  stepLog(9, "Admin promovido conserva is_admin y realiza INSERT/UPDATE/DELETE en catalog_overrides");
} finally {
  // 10. Limpieza de datos y verificación de borrado en cascada
  await serviceClient
    .from("catalog_overrides")
    .delete()
    .eq("doll_id", testDollOverrideId);

  if (userAId) {
    const delA = await serviceClient.auth.admin.deleteUser(userAId);
    assert.ifError(delA.error);
  }
  if (userBId) {
    const delB = await serviceClient.auth.admin.deleteUser(userBId);
    assert.ifError(delB.error);
  }
}

// Verificar que on delete cascade limpió todas las tablas del usuario A
if (userAId) {
  for (const [table, col] of [
    ["profiles", "id"],
    ["user_doll_states", "user_id"],
    ["user_shop_states", "user_id"],
    ["user_purchases", "user_id"],
    ["user_goals", "user_id"],
    ["user_custom_dolls", "user_id"],
    ["user_photos", "user_id"],
  ]) {
    const check = await serviceClient.from(table).select("*").eq(col, userAId);
    assert.ifError(check.error);
    assert.equal(check.data.length, 0, `Cascade debe limpiar ${table}`);
  }
  stepLog(10, "Limpieza y ON DELETE CASCADE verificados tras borrar usuarios de prueba");
}

console.log("✓ Todos los tests del flujo de Supabase pasaron correctamente.");
