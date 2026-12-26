#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAX_CREDENTIAL_BYTES 512

static void fail(const char *message) {
    fprintf(stderr, "ScreenScraper credential embedder: %s\n", message);
    exit(1);
}

static unsigned char *read_secret(const char *path, size_t *length) {
    FILE *file = fopen(path, "rb");
    if (!file) fail("could not open a required build secret");

    unsigned char *buffer = calloc(MAX_CREDENTIAL_BYTES + 1, 1);
    if (!buffer) fail("out of memory");
    const size_t count = fread(buffer, 1, MAX_CREDENTIAL_BYTES + 1, file);
    if (ferror(file)) fail("could not read a required build secret");
    fclose(file);
    if (count == 0 || count > MAX_CREDENTIAL_BYTES) fail("build secret length is invalid");

    size_t trimmed = count;
    while (trimmed > 0 && (buffer[trimmed - 1] == '\n' || buffer[trimmed - 1] == '\r')) trimmed--;
    if (trimmed == 0 || memchr(buffer, 0, trimmed)) fail("build secret contents are invalid");
    *length = trimmed;
    return buffer;
}

static void fill_random(unsigned char *buffer, size_t length) {
    FILE *random = fopen("/dev/urandom", "rb");
    if (!random) fail("could not open the system random source");
    if (fread(buffer, 1, length, random) != length) fail("could not read the system random source");
    fclose(random);
}

static void write_array(FILE *output, const char *name, const unsigned char *bytes, size_t length) {
    fprintf(output, "static volatile const unsigned char %s[%zu] = {", name, length);
    for (size_t index = 0; index < length; index++) {
        fprintf(output, "%s%u", index == 0 ? "" : ",", (unsigned int)bytes[index]);
    }
    fputs("};\n", output);
}

static void generate_helper(int argc, char **argv) {
    if (argc != 5) fail("expected three secret files and one output path");

    // Randomized, padded storage discourages casual inspection, not extraction
    // by an operator who controls the container. Keep the three fields together.
    enum { SHARE = 2048, SIZE = SHARE * 3 };
    unsigned char blob[SIZE];
    fill_random(blob, sizeof(blob));
    size_t pos = 0;
    for (size_t field = 0; field < 3; field++) {
        size_t length = 0;
        unsigned char *value = read_secret(argv[field + 1], &length);
        for (size_t i = 0; i <= length; i++, pos++) {
            blob[3 * pos + 2] = blob[3 * pos] ^ blob[3 * pos + 1] ^ (i == length ? 0 : value[i]);
        }
        explicit_bzero(value, MAX_CREDENTIAL_BYTES + 1);
        free(value);
    }

    FILE *output = fopen(argv[4], "wb");
    if (!output) fail("could not create generated helper source");
    fputs("#define _GNU_SOURCE\n#include <sys/socket.h>\n#include <unistd.h>\n#include <stdio.h>\n#include <stddef.h>\n#include <sys/resource.h>\n", output);
    write_array(output, "payload", blob, sizeof(blob));
    explicit_bzero(blob, sizeof(blob));
    fputs(
        "int main(void) {\n"
        "  const struct rlimit no_core = {0, 0};\n"
        "  if (setrlimit(RLIMIT_CORE, &no_core)) return 1;\n"
        "  struct sockaddr_storage addr;\n"
        "  socklen_t len = sizeof(addr);\n"
        "  if (getsockname(3, (struct sockaddr *)&addr, &len) || addr.ss_family != AF_UNIX) return 1;\n"
        "#ifdef __linux__\n"
        "  struct ucred peer;\n"
        "  len = sizeof(peer);\n"
        "  if (getsockopt(3, SOL_SOCKET, SO_PEERCRED, &peer, &len) || peer.pid != getppid() || peer.uid != geteuid()) return 1;\n"
        "#endif\n"
        "  int fields = 0;\n"
        "  for (size_t i = 0; i < sizeof(payload); i += 3) {\n"
        "    unsigned char c = payload[i] ^ payload[i+1] ^ payload[i+2];\n"
        "    if (write(3, &c, 1) != 1) return 1;\n"
        "    if (!c && ++fields == 3) return 0;\n"
        "  }\n"
        "  return 1;\n"
        "}\n",
        output
    );
    if (fclose(output) != 0) fail("could not finalize generated helper source");

}

static void verify_binary(int argc, char **argv) {
    if (argc != 6 || strcmp(argv[1], "--verify") != 0) {
        fail("expected --verify, three secret files, and one binary path");
    }

    FILE *binary = fopen(argv[5], "rb");
    if (!binary) fail("could not open compiled helper for verification");
    if (fseek(binary, 0, SEEK_END) != 0) fail("could not inspect compiled helper");
    const long binary_size = ftell(binary);
    if (binary_size <= 0 || fseek(binary, 0, SEEK_SET) != 0) fail("compiled helper is invalid");
    unsigned char *binary_bytes = malloc((size_t)binary_size);
    if (!binary_bytes || fread(binary_bytes, 1, (size_t)binary_size, binary) != (size_t)binary_size) {
        fail("could not inspect compiled helper");
    }
    fclose(binary);

    for (size_t field = 0; field < 3; field++) {
        size_t secret_length = 0;
        unsigned char *secret = read_secret(argv[field + 2], &secret_length);
        for (long offset = 0; offset + (long)secret_length <= binary_size; offset++) {
            if (memcmp(binary_bytes + offset, secret, secret_length) == 0) {
                fail("compiled helper contains a plaintext build secret");
            }
        }
        explicit_bzero(secret, MAX_CREDENTIAL_BYTES + 1);
        free(secret);
    }
    free(binary_bytes);
}

int main(int argc, char **argv) {
    if (argc > 1 && strcmp(argv[1], "--verify") == 0) verify_binary(argc, argv);
    else generate_helper(argc, argv);
    return 0;
}
