package com.journey.api_rest_v1.service.campaign;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

import com.journey.api_rest_v1.service.campaign.DiceRoller.Degree;

class DiceRollerTest {

    @Test
    void halfTheRatingOrLowerIsAMajorSuccess() {
        assertEquals(Degree.MAJOR, DiceRoller.degree(30, 60));
        assertEquals(Degree.MAJOR, DiceRoller.degree(16, 60));
        assertEquals(Degree.SUCCESS, DiceRoller.degree(31, 60));
        // Odd ratings: half of 45 is 22.5, so 22 is a major success and 23 is not.
        assertEquals(Degree.MAJOR, DiceRoller.degree(22, 45));
        assertEquals(Degree.SUCCESS, DiceRoller.degree(23, 45));
    }

    @Test
    void aQuarterOfTheRatingOrLowerIsASuperiorSuccess() {
        assertEquals(Degree.SUPERIOR, DiceRoller.degree(15, 60));
        assertEquals(Degree.SUPERIOR, DiceRoller.degree(6, 60));
        assertEquals(Degree.MAJOR, DiceRoller.degree(16, 60));
        // A quarter of 50 is 12.5, so 12 is a superior success and 13 is not.
        assertEquals(Degree.SUPERIOR, DiceRoller.degree(12, 50));
        assertEquals(Degree.MAJOR, DiceRoller.degree(13, 50));
    }

    @Test
    void theRatingItselfSucceedsAndAboveItFails() {
        assertEquals(Degree.SUCCESS, DiceRoller.degree(60, 60));
        assertEquals(Degree.FAILURE, DiceRoller.degree(61, 60));
    }

    @Test
    void criticalsAndFumblesIgnoreTheRating() {
        assertEquals(Degree.CRITICAL, DiceRoller.degree(5, 60));
        assertEquals(Degree.CRITICAL, DiceRoller.degree(1, 3));
        assertEquals(Degree.FUMBLE, DiceRoller.degree(96, 100));
        assertEquals(Degree.FUMBLE, DiceRoller.degree(100, 100));
    }
}
