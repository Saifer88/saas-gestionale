package com.pirris.resource;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.eclipse.microprofile.openapi.annotations.enums.SchemaType;
import org.eclipse.microprofile.openapi.annotations.media.Content;
import org.eclipse.microprofile.openapi.annotations.media.Schema;
import org.eclipse.microprofile.openapi.annotations.parameters.Parameter;
import org.eclipse.microprofile.openapi.annotations.responses.APIResponse;
import org.jboss.resteasy.reactive.RestPath;
import org.jboss.resteasy.reactive.RestQuery;

import com.pirris.dto.agenda.CalendarSlotDto;
import com.pirris.dto.agenda.CalendarView;
import com.pirris.dto.agenda.FreeSlotDto;
import com.pirris.dto.agenda.RescheduleDraftDto;
import com.pirris.dto.agenda.SessionBatchDraftDto;
import com.pirris.dto.agenda.SessionDetailDto;
import com.pirris.dto.agenda.SessionDraftDto;
import com.pirris.dto.agenda.SessionParticipantDraftDto;
import com.pirris.dto.agenda.SessionParticipantDto;
import com.pirris.dto.agenda.UnavailabilityDraftDto;
import com.pirris.dto.agenda.UnavailabilityDto;

import jakarta.annotation.security.RolesAllowed;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

/**
 * Serves the Agenda screen: the day/week/month calendar (sessions and
 * unavailability merged into common slots), sessions with participants and
 * unavailability blocks. Implemented by {@code AgendaResourceImpl}. Every
 * endpoint is tenant-scoped through the service layer and requires an
 * authenticated account.
 */
@Path("/agenda")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@RolesAllowed({ "admin", "user" })
public interface AgendaResource {

    /**
     * Calendar slots of the range containing {@code reference}, ordered by start.
     *
     * @param view      optional DAY | WEEK | MONTH; defaults to WEEK (Monday–Sunday)
     * @param reference optional ISO date inside the range; defaults to today (studio time zone)
     */
    @GET
    List<CalendarSlotDto> calendar(@RestQuery("view") CalendarView view,
            @RestQuery("reference") LocalDate reference);

    /**
     * Free slots of one day inside the configured working hours, avoiding
     * PLANNED sessions and unavailability blocks.
     *
     * @param date            optional ISO date; defaults to today (studio time zone)
     * @param durationMinutes optional slot length; defaults to 60
     */
    @GET
    @Path("/free-slots")
    List<FreeSlotDto> freeSlots(@RestQuery("date") LocalDate date,
            @RestQuery("durationMinutes") Integer durationMinutes);

    // ---- sessions ----

    /** One session with its participants. */
    /**
     * Sessions with participants, newest first; every filter optional and
     * combined with AND. {@code clientId}/{@code packageId} match any
     * participant; {@code from}/{@code to} are inclusive days on the session
     * start; an unknown {@code status} is 400.
     */
    @GET
    @Path("/sessions")
    List<SessionDetailDto> listSessions(@RestQuery("clientId") UUID clientId,
            @RestQuery("packageId") UUID packageId,
            @RestQuery("courseId") UUID courseId,
            @RestQuery("from") LocalDate from,
            @RestQuery("to") LocalDate to,
            @RestQuery("status") String status);

    @GET
    @Path("/sessions/{id}")
    SessionDetailDto sessionDetail(@RestPath UUID id);

    /** Creates a session with participants; responds 201 with the created session. */
    @POST
    @Path("/sessions")
    Response createSession(@Valid SessionDraftDto draft);

    /** Creates planned sessions atomically; row-level rule errors identify the failing session. */
    @POST
    @Path("/sessions/batch")
    @APIResponse(responseCode = "201", description = "Created sessions in request order",
            content = @Content(schema = @Schema(implementation = SessionDetailDto[].class)))
    Response createSessionBatch(@NotNull @Valid SessionBatchDraftDto draft);

    /** Updates a session and its participants. */
    @PUT
    @Path("/sessions/{id}")
    SessionDetailDto updateSession(@RestPath UUID id, @Valid SessionDraftDto draft);

    /** Deletes a session; responds 204. */
    @DELETE
    @Path("/sessions/{id}")
    Response deleteSession(@RestPath UUID id);

    /**
     * Marks a session COMPLETED (no body). Optionally sets the paid flag of direct
     * participants, including on an already completed session. 400 when the status cannot move
     * to COMPLETED or a participant's package is expired or out of credits.
     */
    @POST
    @Path("/sessions/{id}/complete")
    @Consumes(MediaType.WILDCARD)
    SessionDetailDto completeSession(@RestPath UUID id, @RestQuery("paid")
            @Parameter(description = "Set paid for direct participants only; omit to preserve payments.",
                    schema = @Schema(type = SchemaType.BOOLEAN)) String paid);

    /**
     * Moves a PLANNED or PROVISIONAL session to a new start (and optional
     * duration). 400 for any other status; 409 when a PLANNED session lands on
     * a busy slot.
     */
    @POST
    @Path("/sessions/{id}/reschedule")
    SessionDetailDto rescheduleSession(@RestPath UUID id, @Valid RescheduleDraftDto draft);

    /** Adds a participant; responds 201 with the created participant. */
    @POST
    @Path("/sessions/{id}/participants")
    Response addParticipant(@RestPath UUID id, @Valid SessionParticipantDraftDto draft);

    /** Updates a participant of the session. */
    @PUT
    @Path("/sessions/{id}/participants/{participantId}")
    SessionParticipantDto updateParticipant(@RestPath UUID id, @RestPath UUID participantId,
            @Valid SessionParticipantDraftDto draft);

    /** Removes a participant from the session; responds 204. */
    @DELETE
    @Path("/sessions/{id}/participants/{participantId}")
    Response removeParticipant(@RestPath UUID id, @RestPath UUID participantId);

    // ---- unavailability ----

    /** One unavailability block. */
    @GET
    @Path("/unavailabilities/{id}")
    UnavailabilityDto unavailabilityDetail(@RestPath UUID id);

    /** Creates an unavailability block; responds 201 with the created block. */
    @POST
    @Path("/unavailabilities")
    Response createUnavailability(@Valid UnavailabilityDraftDto draft);

    /** Updates an unavailability block. */
    @PUT
    @Path("/unavailabilities/{id}")
    UnavailabilityDto updateUnavailability(@RestPath UUID id, @Valid UnavailabilityDraftDto draft);

    /** Deletes an unavailability block; responds 204. */
    @DELETE
    @Path("/unavailabilities/{id}")
    Response deleteUnavailability(@RestPath UUID id);
}
