import { describe, expect, it } from "vitest";
import {
  EIGHTBITDO_STANDARD_PROFILE_ID,
  STANDARD_GAMEPAD_BUTTON_TEMPLATE,
  detectGamepadFamily,
  resolveGamepadProfile,
} from "@/lib/gamepadProfiles";

describe("8BitDo gamepad detection", () => {
  it.each([
    "8BITDO Ultimate 2C Wireless Controller",
    "Wireless Controller (STANDARD GAMEPAD Vendor: 2DC8 Product: 3106)",
    "2dc8-6003-8BitDo Pro 2",
    "USB VID_2dc8&PID_6006",
  ])("recognizes common browser ids without case sensitivity: %s", (id) => {
    expect(detectGamepadFamily({ id, mapping: "standard" }).family).toBe("8bitdo");
  });

  it.each([
    "Controller firmware build 2dc8",
    "Generic USB Joystick",
  ])("does not steal unrelated or identity-hidden controllers: %s", (id) => {
    expect(detectGamepadFamily({ id, mapping: "standard" }).family).toBe("generic");
  });

  it("uses a clean family label when only the exact USB vendor is exposed", () => {
    const detected = detectGamepadFamily({
      id: "Wireless Controller (STANDARD GAMEPAD Vendor: 2dc8 Product: 3106)",
      mapping: "standard",
    });
    expect(detected.displayName).toBe("8BitDo Controller");
  });
});

describe("8BitDo standard profile resolution", () => {
  it("selects the standard template for a browser-standard 8BitDo pad", () => {
    const profile = resolveGamepadProfile({
      id: "8BitDo Pro 2 (XInput STANDARD GAMEPAD)",
      mapping: "standard",
    });
    expect(profile).toMatchObject({
      family: "8bitdo",
      profileId: EIGHTBITDO_STANDARD_PROFILE_ID,
      mappingSource: "8bitdo-standard",
      usesStandardTemplate: true,
      compatibilityMode: "xinput",
    });
    expect(STANDARD_GAMEPAD_BUTTON_TEMPLATE.face.map(({ index }) => index)).toEqual([0, 1, 2, 3]);
    expect(STANDARD_GAMEPAD_BUTTON_TEMPLATE.dpad.map(({ index }) => index)).toEqual([12, 13, 14, 15]);
  });

  it("keeps DInput and other non-standard mappings on browser pass-through", () => {
    expect(resolveGamepadProfile({
      id: "8BitDo SN30 Pro (DInput)",
      mapping: "",
    })).toMatchObject({
      family: "8bitdo",
      profileId: "automatic",
      mappingSource: "browser-passthrough",
      usesStandardTemplate: false,
      compatibilityMode: "dinput",
    });
  });

  it("recognizes Switch-mode compatibility while retaining the standard template", () => {
    expect(resolveGamepadProfile({
      id: "Pro Controller (Vendor: 2dc8 Product: 6006)",
      mapping: "standard",
    })).toMatchObject({
      profileId: EIGHTBITDO_STANDARD_PROFILE_ID,
      compatibilityMode: "switch",
      usesStandardTemplate: true,
    });
  });

  it("gives an existing custom mapping precedence over family templates", () => {
    expect(resolveGamepadProfile(
      { id: "8BitDo Ultimate Controller", mapping: "standard" },
      { customProfileId: "device-ultimate-custom", customProfileName: "My Ultimate mapping" },
    )).toMatchObject({
      family: "8bitdo",
      profileId: "device-ultimate-custom",
      profileName: "My Ultimate mapping",
      mappingSource: "custom",
      usesStandardTemplate: false,
    });
  });

  it("preserves the existing generic standard fallback", () => {
    expect(resolveGamepadProfile({
      id: "Xbox Wireless Controller (STANDARD GAMEPAD)",
      mapping: "standard",
    })).toMatchObject({
      family: "xbox",
      profileId: "xbox-standard",
      mappingSource: "browser-standard",
      usesStandardTemplate: true,
    });
  });

  it.each([
    ["Sony DualShock 3 (STANDARD GAMEPAD Vendor: 054c Product: 0268)", "playstation", "playstation-standard"],
    ["Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)", "playstation", "playstation-standard"],
    ["DualSense Wireless Controller", "playstation", "playstation-standard"],
    ["Xbox 360 Controller (XInput STANDARD GAMEPAD)", "xbox", "xbox-standard"],
    ["Xbox One Controller", "xbox", "xbox-standard"],
    ["Xbox Series Controller", "xbox", "xbox-standard"],
  ])("selects the expected modern family/profile for %s", (id, family, profileId) => {
    expect(resolveGamepadProfile({ id, mapping: "standard" })).toMatchObject({
      family,
      profileId,
      usesStandardTemplate: true,
    });
  });
});
