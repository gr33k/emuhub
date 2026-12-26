#include "rc_hash.h"

#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static void print_hash_error(const char* message)
{
  if (message && *message)
    fprintf(stderr, "%s\n", message);
}

int main(int argc, char** argv)
{
  char hash[33] = {0};
  char* end = NULL;
  unsigned long console_id;

  if (argc != 3)
  {
    fprintf(stderr, "usage: emuhub-rcheevos-hash <console-id> <content-path>\n");
    return 64;
  }

  errno = 0;
  console_id = strtoul(argv[1], &end, 10);
  if (errno != 0 || !end || *end != '\0' || console_id < 1 || console_id > UINT32_MAX)
  {
    fprintf(stderr, "invalid console id\n");
    return 64;
  }

  rc_hash_init_error_message_callback(print_hash_error);
  if (!rc_hash_generate_from_file(hash, (uint32_t)console_id, argv[2]))
  {
    fprintf(stderr, "unable to hash content\n");
    return 65;
  }

  printf("%s\n", hash);
  return 0;
}
