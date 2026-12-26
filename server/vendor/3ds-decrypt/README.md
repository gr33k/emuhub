# 3DS decryptor provenance

`LICENSE` is an unmodified copy from
[aszuraz/3DS-Decrypt](https://github.com/aszuraz/3DS-Decrypt) commit
`bbe6514f0a575512b8e3d26455b78da32249d5b6` (GPL-3.0).
`decrypt_3ds.py` comes from the same commit. EmuHub changed only its first
two imports to try Debian's `Cryptodome` namespace and then the upstream
`Crypto` namespace, so the same script works in the NAS image and isolated
Python test environment.

- upstream `decrypt_3ds.py` SHA-256: `a30bf5a2e0461638b7a10c97bfbf09fc5b3cc4e9a8adae733c6623dc82bda97c`
- EmuHub `decrypt_3ds.py` SHA-256: `36fd84d61397cc7e12951b3ed203a4213df2724580b0aee1114aa76a1b3f428b`
- `LICENSE` SHA-256: `3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986`

EmuHub launches this script as a separate process on a private working copy.
The script itself edits that copy in place. It never receives the mounted ROM
path. The server validates every output partition before promoting it into
private managed storage. The script is GPL-3.0; retain its license and source
with any distributed image.
