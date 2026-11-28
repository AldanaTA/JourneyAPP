package com.journey.api_rest_v1.dto.admin;

import java.util.List;

/** One page of the admin user list, plus how many users match in total. */
public record AdminUserPageDto(List<AdminUserDto> users, long total, int page, int size) {
}
