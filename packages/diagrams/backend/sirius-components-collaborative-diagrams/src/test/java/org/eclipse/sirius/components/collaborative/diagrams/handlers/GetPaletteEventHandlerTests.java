/*******************************************************************************
 * Copyright (c) 2019, 2026 Obeo.
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v2.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Obeo - initial API and implementation
 *******************************************************************************/
package org.eclipse.sirius.components.collaborative.diagrams.handlers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;

import org.eclipse.sirius.components.collaborative.api.ChangeDescription;
import org.eclipse.sirius.components.collaborative.api.ChangeKind;
import org.eclipse.sirius.components.collaborative.diagrams.DiagramContext;
import org.eclipse.sirius.components.collaborative.diagrams.DiagramQueryService;
import org.eclipse.sirius.components.collaborative.diagrams.api.IPaletteProvider;
import org.eclipse.sirius.components.collaborative.diagrams.dto.GetPaletteInput;
import org.eclipse.sirius.components.collaborative.diagrams.palette.api.IDiagramPaletteCustomizer;
import org.eclipse.sirius.components.palette.dto.Palette;
import org.eclipse.sirius.components.palette.dto.GetPaletteSuccessPayload;
import org.eclipse.sirius.components.collaborative.diagrams.palette.GetPaletteEventHandler;
import org.eclipse.sirius.components.collaborative.messages.ICollaborativeMessageService;
import org.eclipse.sirius.components.core.api.ErrorPayload;
import org.eclipse.sirius.components.core.api.IEditingContext;
import org.eclipse.sirius.components.core.api.IPayload;
import org.eclipse.sirius.components.core.api.IRepresentationDescriptionSearchService;
import org.eclipse.sirius.components.diagrams.description.DiagramDescription;
import org.eclipse.sirius.components.representations.IRepresentationDescription;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import reactor.core.publisher.Sinks;

/**
 * Tests palette queries whose selection no longer belongs to the current diagram snapshot.
 *
 * @author Denis Nikiforov
 */
public class GetPaletteEventHandlerTests {

    private static final String DIAGRAM_ID = "diagram";

    private static final String DELETED_ID = "deleted";

    public static Stream<List<String>> obsoleteSelections() {
        return Stream.of(null, List.of(), List.of(DELETED_ID), List.of(DIAGRAM_ID, DELETED_ID), List.of(DELETED_ID, "also-deleted"));
    }

    @ParameterizedTest
    @MethodSource("obsoleteSelections")
    public void testObsoleteSelectionHasNoTools(List<String> ids) {
        var diagram = new TestDiagramBuilder().getDiagram(DIAGRAM_ID);
        IEditingContext editingContext = () -> "context";
        var description = mock(DiagramDescription.class);
        var search = new IRepresentationDescriptionSearchService.NoOp() {
            @Override
            public Optional<IRepresentationDescription> findById(IEditingContext context, String id) {
                return Optional.of(description);
            }
        };
        var handler = new GetPaletteEventHandler(search, new DiagramQueryService(), List.of(), List.of(),
                new ICollaborativeMessageService.NoOp(), new SimpleMeterRegistry());
        var payload = Sinks.<IPayload>one();
        var changes = Sinks.many().unicast().<ChangeDescription>onBackpressureBuffer();
        var input = new GetPaletteInput(UUID.randomUUID(), editingContext.getId(), diagram.getId(), ids);

        handler.handle(payload, changes, editingContext, new DiagramContext(diagram), input);

        assertThat(payload.asMono().block()).isInstanceOfSatisfying(GetPaletteSuccessPayload.class, success -> {
            assertThat(success.id()).isEqualTo(input.id());
            assertThat(success.palette()).isNotNull();
            assertThat(success.palette().quickAccessTools()).isEmpty();
            assertThat(success.palette().paletteEntries()).isEmpty();
        });
        assertThat(changes.asFlux().blockFirst().getKind()).isEqualTo(ChangeKind.NOTHING);
    }

    @ParameterizedTest
    @ValueSource(booleans = { false, true })
    public void testPaletteCustomizationRequiresAPalette(boolean providerHasPalette) {
        var diagram = new TestDiagramBuilder().getDiagram(DIAGRAM_ID);
        IEditingContext editingContext = () -> "context";
        var description = mock(DiagramDescription.class);
        var search = new IRepresentationDescriptionSearchService.NoOp() {
            @Override
            public Optional<IRepresentationDescription> findById(IEditingContext context, String id) {
                return Optional.of(description);
            }
        };
        var palette = Palette.newPalette("original").quickAccessTools(List.of()).paletteEntries(List.of()).build();
        var customizedPalette = Palette.newPalette("customized").quickAccessTools(List.of()).paletteEntries(List.of()).build();
        var provider = mock(IPaletteProvider.class);
        when(provider.canHandle(any(), any(), any(), any())).thenReturn(true);
        if (providerHasPalette) {
            when(provider.handle(any(), any(), any(), any())).thenReturn(palette);
        }
        var customizer = mock(IDiagramPaletteCustomizer.class);
        when(customizer.canHandle(any(), any(), any())).thenReturn(true);
        when(customizer.customize(any(), any(), any(), any())).thenReturn(customizedPalette);
        var handler = new GetPaletteEventHandler(search, new DiagramQueryService(), List.of(provider), List.of(customizer),
                new ICollaborativeMessageService.NoOp(), new SimpleMeterRegistry());
        var payload = Sinks.<IPayload>one();
        var changes = Sinks.many().unicast().<ChangeDescription>onBackpressureBuffer();
        var input = new GetPaletteInput(UUID.randomUUID(), editingContext.getId(), diagram.getId(), List.of(diagram.getId()));

        handler.handle(payload, changes, editingContext, new DiagramContext(diagram), input);

        if (providerHasPalette) {
            assertThat(payload.asMono().block()).isInstanceOfSatisfying(GetPaletteSuccessPayload.class,
                    success -> assertThat(success.palette()).isSameAs(customizedPalette));
        } else {
            assertThat(payload.asMono().block()).isInstanceOf(ErrorPayload.class);
            verifyNoInteractions(customizer);
        }
        assertThat(changes.asFlux().blockFirst().getKind()).isEqualTo(ChangeKind.NOTHING);
    }
}
